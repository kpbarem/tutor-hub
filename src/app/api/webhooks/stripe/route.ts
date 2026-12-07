import { NextRequest, NextResponse } from "next/server";
import type Stripe from "stripe";
import { stripe } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/email";
import { createNotification } from "@/lib/create-notification";

// This is the ONLY source of truth for whether a payment actually succeeded.
// The success_url redirect in the checkout flow just means "the browser came
// back". it says nothing about whether the card was actually charged. Never
// mark a payment as paid from a redirect; only ever do it here, from Stripe
// itself, after verifying the request really came from Stripe.
export async function POST(request: NextRequest) {
  const body = await request.text();
  const signature = request.headers.get("stripe-signature");

  if (!signature) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  const webhookSecrets = [
    process.env.STRIPE_WEBHOOK_SECRET,
    process.env.STRIPE_CONNECT_WEBHOOK_SECRET,
  ].filter((secret): secret is string => Boolean(secret));

  if (webhookSecrets.length === 0) {
    console.error("No Stripe webhook secrets configured");

    return NextResponse.json(
      { error: "Webhook configuration missing" },
      { status: 500 }
    );
  }

  let event: Stripe.Event | null = null;

  for (const secret of webhookSecrets) {
    try {
      event = stripe.webhooks.constructEvent(
        body,
        signature,
        secret
      );

      break;
    } catch {
      // Try the next configured signing secret.
    }
  }

  if (!event) {
    console.error("Stripe webhook signature verification failed");

    return NextResponse.json(
      { error: "Invalid signature" },
      { status: 400 }
    );
  }

  const supabase = createAdminClient();

  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const session = event.data.object as Stripe.Checkout.Session;
      // A completed checkout does not necessarily mean
      // that payment has been successfully collected.
      if (session.payment_status !== "paid") {
        break;
      }

      // Handle prepaid lesson purchases separately.
      if (session.metadata?.payment_type === "lesson_purchase") {
        const paymentId = session.metadata.payment_id;

        if (
          !paymentId ||
          session.client_reference_id !== paymentId ||
          session.mode !== "payment" ||
          session.amount_total === null ||
          !session.currency
        ) {
          console.error(
            "Invalid lesson purchase session:",
            session.id
          );

          return NextResponse.json(
            { error: "Invalid lesson purchase session" },
            { status: 400 }
          );
        }

        const { data: newlyFulfilled, error: fulfillmentError } =
          await supabase.rpc("fulfill_lesson_purchase", {
            p_payment_id: paymentId,
            p_external_reference: session.id,
            p_amount_cents: session.amount_total,
            p_currency: session.currency,
          });

        if (fulfillmentError) {
          console.error(
            "Lesson purchase fulfillment failed:",
            paymentId,
            session.id,
            fulfillmentError.message
          );

          return NextResponse.json(
            { error: "Lesson purchase fulfillment failed" },
            { status: 500 }
          );
        }

        if (newlyFulfilled) {
          console.info("Lesson purchase fulfilled:", paymentId);

          try {
            const { data: purchase, error: purchaseError } =
              await supabase
                .from("payments")
                .select(`
          student_id,
          tutor_account_id,
          amount_cents,
          lesson_quantity
        `)
                .eq("id", paymentId)
                .single();

            if (purchaseError || !purchase) {
              throw new Error(
                purchaseError?.message ?? "Purchase not found"
              );
            }

            const quantity = purchase.lesson_quantity;
            const amount = (purchase.amount_cents / 100).toFixed(2);
            const lessonLabel = quantity === 1
              ? "lesson credit"
              : "lesson credits";

            const { data: student, error: studentError } =
              await supabase
                .from("students")
                .select("name, profile_id")
                .eq("id", purchase.student_id)
                .single();

            if (studentError) {
              console.error(
                "Failed to load student for purchase notification:",
                studentError.message
              );
            }

            const { data: tutorAccount, error: tutorError } =
              await supabase
                .from("tutor_accounts")
                .select("owner_profile_id")
                .eq("id", purchase.tutor_account_id)
                .single();

            if (tutorError) {
              console.error(
                "Failed to load tutor for purchase notification:",
                tutorError.message
              );
            }

            const notifications: Promise<unknown>[] = [];

            if (student?.profile_id) {
              notifications.push(
                createNotification(
                  supabase,
                  student.profile_id,
                  "payment_confirmed",
                  `Payment of $${amount} confirmed. ${quantity} ${lessonLabel} added to your balance.`,
                  "/portal"
                )
              );
            }

            if (tutorAccount?.owner_profile_id) {
              notifications.push(
                createNotification(
                  supabase,
                  tutorAccount.owner_profile_id,
                  "payment_received",
                  `${student?.name ?? "A student"} purchased ${quantity} ${lessonLabel} for $${amount}.`,
                  `/dashboard/students/${purchase.student_id}`
                )
              );
            }

            const results = await Promise.allSettled(notifications);

            for (const result of results) {
              if (result.status === "rejected") {
                console.error(
                  "Lesson purchase notification failed:",
                  result.reason
                );
              }
            }
          } catch (err) {
            console.error(
              "Failed to send lesson purchase notifications:",
              paymentId,
              err
            );
          }
        } else {
          console.info("Lesson purchase already fulfilled:", paymentId);
        }
        break;
      }

      const { data: payment, error } = await supabase
        .from("payments")
        .update({ status: "paid" })
        .eq("external_reference", session.id)
        .eq("payment_type", "manual")
        .eq("payment_method", "stripe")
        .eq("amount_cents", session.amount_total)
        .ilike("currency", session.currency ?? "")
        .in("status", ["pending", "failed"])
        .select("amount_cents, student_id, tutor_account_id")
        .maybeSingle();

      if (error) {
        console.error("Payment update failed:", error.message);

        return NextResponse.json(
          { error: "Payment update failed" },
          { status: 500 }
        );
      }

      if (!payment) {
        break;
      }

      if (payment) {
        const amount = (payment.amount_cents / 100).toFixed(2);

        const { data: student } = await supabase
          .from("students")
          .select("name, email, profile_id")
          .eq("id", payment.student_id)
          .single();

        if (student?.email) {
          await sendEmail({
            to: student.email,
            subject: `Payment confirmed: $${amount}`,
            html: `<p>Hi ${student.name},</p><p>Your payment of <strong>$${amount}</strong> has been confirmed. Thank you!</p>`,
          });
        }

        if (student?.profile_id) {
          await createNotification(supabase, student.profile_id, "payment_confirmed", `Payment of $${amount} confirmed`, "/portal/payments");
        }

        const { data: tutorAccount } = await supabase
          .from("tutor_accounts")
          .select("owner_profile_id")
          .eq("id", payment.tutor_account_id)
          .single();

        if (tutorAccount?.owner_profile_id) {
          const { data: tutorUser, error: tutorLookupError } = await supabase.auth.admin.getUserById(tutorAccount.owner_profile_id);

          if (tutorLookupError) {
            console.error("Failed to look up tutor email for payment notice:", tutorLookupError.message);
          } else if (tutorUser?.user?.email) {
            await sendEmail({
              to: tutorUser.user.email,
              subject: `You received a payment: $${amount}`,
              html: `<p>${student?.name ?? "A student"} paid <strong>$${amount}</strong>.</p><p><a href="${process.env.NEXT_PUBLIC_SITE_URL}/dashboard/students/${payment.student_id}">View student →</a></p>`,
            });
          }
          await createNotification(
            supabase,
            tutorAccount.owner_profile_id,
            "payment_received",
            `${student?.name ?? "A student"} paid $${amount}`,
            `/dashboard/students/${payment.student_id}`
          );
        }
      }
      break;
    }

    case "checkout.session.expired":
    case "checkout.session.async_payment_failed": {
      const session = event.data.object as Stripe.Checkout.Session;

      if (session.payment_status === "paid") {
        break;
      }

      let paymentQuery = supabase
        .from("payments")
        .update({ status: "failed" })
        .eq("external_reference", session.id)
        .eq("status", "pending");

      if (session.metadata?.payment_type === "lesson_purchase") {
        const paymentId = session.metadata.payment_id;

        if (
          !paymentId ||
          session.client_reference_id !== paymentId
        ) {
          console.error(
            "Invalid failed lesson purchase session:",
            session.id
          );

          return NextResponse.json(
            { error: "Invalid lesson purchase session" },
            { status: 400 }
          );
        }

        paymentQuery = paymentQuery
          .eq("id", paymentId)
          .eq("payment_type", "lesson_purchase");
      } else {
        paymentQuery = paymentQuery
          .eq("payment_type", "manual");
      }

      const { error } = await paymentQuery;

      if (error) {
        console.error(
          "Failed to update unsuccessful payment:",
          session.id,
          error.message
        );

        return NextResponse.json(
          { error: "Database update failed" },
          { status: 500 }
        );
      }

      break;
    }
    case "account.updated": {
      const account = event.data.object as Stripe.Account;

      await supabase
        .from("tutor_accounts")
        .update({ stripe_payouts_enabled: account.payouts_enabled ?? false })
        .eq("stripe_connect_account_id", account.id);
      break;
    }

    default:
      // Other event types are ignored for now.
      break;
  }

  return NextResponse.json({ received: true });
}
