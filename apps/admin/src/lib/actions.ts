import type { ReviewFormValues, TeamMemberFormValues } from "./schemas";

export async function saveReviewAction(data: ReviewFormValues) {
  void data;
  return { success: false, error: "Review management is not connected to Supabase." };
}

export async function saveTeamMemberAction(data: TeamMemberFormValues) {
  void data;
  return { success: false, error: "Team member management is not connected to Supabase." };
}
