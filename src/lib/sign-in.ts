import { supabase } from "@/integrations/supabase/client";

/**
 * Password sign-in. Unconfirmed emails are never force-confirmed here —
 * users must confirm via the emailed link (security audit W1).
 */
export async function signInWithPasswordUnblocked(email: string, password: string) {
  return supabase.auth.signInWithPassword({ email: email.trim(), password });
}
