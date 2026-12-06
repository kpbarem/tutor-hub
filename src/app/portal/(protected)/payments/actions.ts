"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { stripe } from "@/lib/stripe";
import { createClient } from "@/lib/supabase/server";
import { getStudentRecord } from "@/lib/get-student-record";
import { createAdminClient } from "@/lib/supabase/admin";

export async function createPaymentAsStudent(formData: FormData) {
  const supabase = await createClient();
  const student = await getStudentRecord(supabase);
  if (!student) redirect("/portal/login");

  const { data: tutorAccount, error: tutorError } = await supabase
    .from("tutor_accounts")
    .select("stripe_connect_account_id, stripe_payouts_enabled")
    .eq("id", student.tutor_account_id)
    .single();

  if (tutorError) {
    console.error("Failed to load tutor account for student payment:", tutorError.message);
    throw new Error("Could not find your tutor's payment settings.");
  }
  if (!tutorAccount?.stripe_connect_account_id || !tutorAccount.stripe_payouts_enabled) {
    throw new Error("Your tutor hasn't finished setting up payments yet.");
  }

  const amountCents = Math.round(Number(formData.get("amount")) * 100);
  if (!amountCents || amountCents <= 0) {
    throw new Error("Enter a valid payment amount.");
  }

  const headersList = await headers();
  const origin = process.env.NEXT_PUBLIC_SITE_URL ?? `http://${headersList.get("host")}`;

  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    line_items: [
      {
        price_data: {
          currency: "usd",
          product_data: { name: "Payment to your tutor" },
          unit_amount: amountCents,
        },
        quantity: 1,
      },
    ],
    payment_intent_data: {
      transfer_data: { destination: tutorAccount.stripe_connect_account_id },
    },
    success_url: `${origin}/portal/payments?payment=success`,
    cancel_url: `${origin}/portal/payments?payment=cancelled`,
  });

  const admin = createAdminClient();

  const { data: insertedRows, error: insertError } = await admin
    .from("payments")
    .insert({
      tutor_account_id: student.tutor_account_id,
      student_id: student.id,
      amount_cents: amountCents,
      currency: "usd",
      status: "pending",
      payment_method: "stripe",
      payment_type: "manual",
      external_reference: session.id,
    })
    .select("id");

  if (insertError || !insertedRows?.length) {
    console.error(
      "Failed to record student-initiated payment:",
      session.id,
      insertError?.message
    );

    try {
      await stripe.checkout.sessions.expire(session.id);
    } catch (expireError) {
      console.error(
        "Failed to expire unrecorded checkout session:",
        session.id,
        expireError
      );
    }

    throw new Error(
      "Could not record payment — please try again."
    );
  }

  console.log("Student payment session created:", session.id, "for", amountCents, "cents");
  redirect(session.url!);
}

export async function purchaseLessonCredits(formData: FormData) {
  const supabase = await createClient();
  const student = await getStudentRecord(supabase);

  if (!student) redirect("/portal/login");

  // 1. Validate the requested lesson quantity.
  const quantityInput = String(
    formData.get("quantity") ?? ""
  ).trim();

  const quantity = Number(quantityInput);

  if (
    !/^\d+$/.test(quantityInput) ||
    !Number.isSafeInteger(quantity) ||
    quantity < 1 ||
    quantity > 100
  ) {
    throw new Error(
      "Enter a lesson quantity between 1 and 100."
    );
  }

  // 2. Retrieve the student's billing settings.
  const { data: billingSettings, error: billingError } =
    await supabase
      .from("student_billing_settings")
      .select("prepaid_enabled, lesson_price_cents")
      .eq("student_id", student.id)
      .maybeSingle();

  if (billingError) {
    console.error(
      "Failed to load billing settings:",
      billingError.message
    );
    throw new Error("Could not load your billing settings.");
  }

  if (
    !billingSettings?.prepaid_enabled ||
    billingSettings.lesson_price_cents === null ||
    billingSettings.lesson_price_cents <= 0
  ) {
    throw new Error(
      "Prepaid lesson purchases are not available."
    );
  }

  // 3. Calculate the purchase amount.
  const unitPriceCents = billingSettings.lesson_price_cents;
  const amountCents = unitPriceCents * quantity;

  if (
    !Number.isSafeInteger(amountCents) ||
    amountCents < 50 ||
    amountCents > 99999999
  ) {
    throw new Error("Invalid purchase amount.");
  }

  // 4. Retrieve the tutor's Stripe Connect settings.
  const { data: tutorAccount, error: tutorError } =
    await supabase
      .from("tutor_accounts")
      .select(`
                stripe_connect_account_id,
                stripe_payouts_enabled
            `)
      .eq("id", student.tutor_account_id)
      .single();

  if (tutorError) {
    console.error(
      "Failed to load tutor payment settings:",
      tutorError.message
    );
    throw new Error("Could not load tutor payment settings.");
  }

  if (
    !tutorAccount?.stripe_connect_account_id ||
    !tutorAccount.stripe_payouts_enabled
  ) {
    throw new Error(
      "Your tutor hasn't finished setting up payments yet."
    );
  }

  // 5. Retrieve the trusted application URL.
  const origin = process.env.NEXT_PUBLIC_SITE_URL
    ?.replace(/\/+$/, "");

  if (!origin) {
    throw new Error("Payment configuration is unavailable.");
  }

  const admin = createAdminClient();

  // 6. Create the pending payment record.
  const { data: payment, error: paymentError } =
    await admin
      .from("payments")
      .insert({
        tutor_account_id: student.tutor_account_id,
        student_id: student.id,
        payment_type: "lesson_purchase",
        lesson_quantity: quantity,
        lesson_unit_price_cents: unitPriceCents,
        amount_cents: amountCents,
        currency: "usd",
        status: "pending",
        payment_method: "stripe",
      })
      .select("id")
      .single();

  if (paymentError || !payment) {
    console.error(
      "Failed to create lesson purchase:",
      paymentError?.message
    );
    throw new Error("Could not create your lesson purchase.");
  }

  // 7. Create the Stripe Checkout session.
  const session = await stripe.checkout.sessions.create(
    {
      mode: "payment",
      payment_method_types: ["card"],
      line_items: [
        {
          price_data: {
            currency: "usd",
            product_data: {
              name: "Prepaid tutoring lesson",
            },
            unit_amount: unitPriceCents,
          },
          quantity,
        },
      ],
      payment_intent_data: {
        transfer_data: {
          destination:
            tutorAccount.stripe_connect_account_id,
        },
      },
      client_reference_id: payment.id,
      metadata: {
        payment_id: payment.id,
        payment_type: "lesson_purchase",
      },
      success_url:
        `${origin}/portal/payments?payment=success`,
      cancel_url:
        `${origin}/portal/payments?payment=cancelled`,
    },
    {
      idempotencyKey: `lesson-purchase-${payment.id}`,
    }
  );

  // 8. Associate the Stripe session with our payment.
  const { data: linkedPayment, error: linkError } =
    await admin
      .from("payments")
      .update({
        external_reference: session.id,
      })
      .eq("id", payment.id)
      .eq("status", "pending")
      .is("external_reference", null)
      .select("id")
      .single();

  if (linkError || !linkedPayment || !session.url) {
    console.error(
      "Failed to link lesson purchase checkout:",
      payment.id,
      session.id,
      linkError?.message
    );

    // Prevent the student from using an unlinked session.
    try {
      await stripe.checkout.sessions.expire(session.id);
    } catch (expireError) {
      console.error(
        "Failed to expire checkout session:",
        session.id,
        expireError
      );
    }

    throw new Error("Could not initialize your checkout.");
  }

  // 9. Redirect the student to Stripe Checkout.
  redirect(session.url);
}