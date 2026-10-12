import type { SupabaseClient } from "@supabase/supabase-js";

export async function checkScheduleConflict(
  supabase: SupabaseClient,
  tutorAccountId: string,
  startsAt: Date,
  endsAt: Date,
  excludeLessonId?: string
): Promise<string | null> {
  let lessonsQuery = supabase
    .from("lessons")
    .select("id")
    .eq("tutor_account_id", tutorAccountId)
    .neq("status", "cancelled")
    .lt("starts_at", endsAt.toISOString())
    .gt("ends_at", startsAt.toISOString());

  if (excludeLessonId) {
    lessonsQuery = lessonsQuery.neq("id", excludeLessonId);
  }

  const blocksQuery = supabase
    .from("availability_blocks")
    .select("id")
    .eq("tutor_account_id", tutorAccountId)
    .lt("starts_at", endsAt.toISOString())
    .gt("ends_at", startsAt.toISOString());

  const [lessonsResult, blocksResult] = await Promise.all([lessonsQuery, blocksQuery]);

  if (lessonsResult.error) {
    console.error("Failed to check lesson conflicts:", lessonsResult.error.message);
    return "Could not verify availability — please try again.";
  }
  if (lessonsResult.data && lessonsResult.data.length > 0) {
    return "That time overlaps with an existing lesson.";
  }

  if (blocksResult.error) {
    console.error("Failed to check availability blocks:", blocksResult.error.message);
    return "Could not verify availability — please try again.";
  }
  if (blocksResult.data && blocksResult.data.length > 0) {
    return "Your tutor isn't available at that time.";
  }

  return null;
}