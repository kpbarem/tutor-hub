"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getTutorAccountId } from "@/lib/get-tutor-account";

type BillingActionResult = {
    success: boolean;
    message: string;
};

export async function saveBillingSettings(
    studentId: string,
    _previous: BillingActionResult,
    formData: FormData
): Promise<BillingActionResult> {
    const supabase = await createClient();
    const tutorAccountId = await getTutorAccountId(supabase);

    if (!tutorAccountId) {
        return {
            success: false,
            message: "Not authorized.",
        };
    }

    // Verify that the student belongs to this tutor.
    const { data: student, error: studentError } = await supabase
        .from("students")
        .select("id")
        .eq("id", studentId)
        .eq("tutor_account_id", tutorAccountId)
        .maybeSingle();

    if (studentError || !student) {
        return {
            success: false,
            message: "Student not found.",
        };
    }

    // Convert the lesson price into integer cents.
    const price = String(formData.get("lessonPrice") ?? "").trim();
    const cents = Math.round(Number(price) * 100);

    if (
        !/^\d+(\.\d{1,2})?$/.test(price) ||
        !Number.isSafeInteger(cents) ||
        cents <= 0 ||
        cents > 2147483647
    ) {
        return {
            success: false,
            message: "Enter a valid positive lesson price.",
        };
    }

    // Billing settings are read-only for authenticated users.
    // Use the admin client after verifying tutor ownership.
    const admin = createAdminClient();

    const { error } = await admin
        .from("student_billing_settings")
        .upsert(
            {
                student_id: student.id,
                lesson_price_cents: cents,
                lesson_duration_minutes: 60,
                updated_at: new Date().toISOString(),
            },
            { onConflict: "student_id" }
        );

    if (error) {
        console.error("Saving billing settings failed:", error.message);

        return {
            success: false,
            message: "Could not save billing settings. Please try again.",
        };
    }

    revalidatePath(`/dashboard/students/${student.id}`);

    return {
        success: true,
        message: "Billing settings saved.",
    };
}


export async function adjustLessonCredits(
    studentId: string,
    _previous: BillingActionResult,
    formData: FormData
): Promise<BillingActionResult> {
    const supabase = await createClient();
    const tutorAccountId = await getTutorAccountId(supabase);

    if (!tutorAccountId) {
        return {
            success: false,
            message: "Not authorized.",
        };
    }

    // Verify that the student belongs to this tutor.
    const { data: student, error: studentError } = await supabase
        .from("students")
        .select("id")
        .eq("id", studentId)
        .eq("tutor_account_id", tutorAccountId)
        .maybeSingle();

    if (studentError || !student) {
        return {
            success: false,
            message: "Student not found.",
        };
    }

    const operation = formData.get("operation");
    const quantityInput = String(
        formData.get("quantity") ?? ""
    ).trim();
    const quantity = Number(quantityInput);
    const description = String(
        formData.get("description") ?? ""
    ).trim();

    // Validate the adjustment direction.
    if (operation !== "add" && operation !== "remove") {
        return {
            success: false,
            message: "Invalid adjustment type.",
        };
    }

    // Validate the number of lessons.
    if (
        !/^\d+$/.test(quantityInput) ||
        !Number.isSafeInteger(quantity) ||
        quantity < 1 ||
        quantity > 1000
    ) {
        return {
            success: false,
            message: "Enter a whole number between 1 and 1000.",
        };
    }

    // Require a reason for the adjustment.
    if (!description || description.length > 500) {
        return {
            success: false,
            message: "Enter a reason of up to 500 characters.",
        };
    }

    const signedQuantity =
        operation === "add" ? quantity : -quantity;

    const admin = createAdminClient();

    const { data: newBalance, error } = await admin.rpc(
        "adjust_lesson_credits",
        {
            p_student_id: student.id,
            p_tutor_account_id: tutorAccountId,
            p_quantity: signedQuantity,
            p_description: description,
        }
    );

    if (error) {
        console.error(
            "Adjusting lesson credits failed:",
            error.message
        );

        if (error.message === "Insufficient lesson credits") {
            return {
                success: false,
                message: "This student does not have enough lesson credits.",
            };
        }

        return {
            success: false,
            message: "Could not adjust lesson credits. Please try again.",
        };
    }

    revalidatePath(`/dashboard/students/${student.id}`);

    return {
        success: true,
        message: `Lesson credits updated. New balance: ${newBalance}.`,
    };
}