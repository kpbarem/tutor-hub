import { createClient } from "@/lib/supabase/server";
import { getTutorTimezone } from "@/lib/get-tutor-timezone";
import { updateTutorTimezone } from "@/app/dashboard/settings/actions";
import { TimezoneBanner } from "./timezone-banner";


//just a small wrapper to fetch saved timezone so that the shell does not need data fetching
export async function TutorTimezoneBanner() {
  const supabase = await createClient();
  const timezone = await getTutorTimezone(supabase);
  return <TimezoneBanner scope="tutor" savedTimezone={timezone} action={updateTutorTimezone} />;
}