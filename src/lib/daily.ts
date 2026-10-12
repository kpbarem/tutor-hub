// Rooms are created with an expiry of (lesson end + 1 hour). When a lesson moves, the
// expiry has to move with it, or the join link silently dies at the OLD time so this will update that.
export async function extendDailyRoom(lessonId: string, endsAt: Date) {
  if (!process.env.DAILY_API_KEY) {
    console.error("DAILY_API_KEY missing — cannot update room expiry for lesson", lessonId);
    return false;
  }

  const response = await fetch(`https://api.daily.co/v1/rooms/lesson-${lessonId}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.DAILY_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ properties: { exp: Math.floor(endsAt.getTime() / 1000) + 60 * 60 } }),
  });

  if (!response.ok) {
    console.error("Failed to update Daily room expiry:", response.status, await response.text());
    return false;
  }

  console.log("Daily room expiry updated for lesson", lessonId);
  return true;
}