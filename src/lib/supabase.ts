import { createClient, SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    /^https?:\/\//i.test(supabaseUrl)
);

/**
 * Reusable browser-side Supabase client.
 * Only uses the public anon key — never expose the service_role key in frontend code.
 */
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export function requireSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your environment variables.'
    );
  }
  return supabase;
}

export function extractErrorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (!err) return fallback;
  if (typeof err === 'string') return err;
  if (typeof err === 'object' && 'message' in err && typeof (err as { message?: unknown }).message === 'string') {
    const msg = (err as { message: string }).message;
    // Translate common Postgres/Supabase errors into friendly language
    if (msg.includes('uq_classes_school_name_ci')) return 'A class with this name already exists.';
    if (msg.includes('uq_sessions_school_name_ci')) return 'This academic session already exists.';
    if (msg.includes('uq_terms_session_name_ci')) return 'This term already exists for the selected session.';
    if (msg.includes('uq_fee_structures_unique_period')) {
      return 'A fee structure already exists for this class, session, and term.';
    }
    if (msg.includes('uq_fee_items_structure_name_ci')) {
      return 'Duplicate fee item name in this fee structure. Each item must have a unique name.';
    }
    if (msg.includes('uq_sfa_student_period')) {
      return 'This student already has a fee assignment for the selected session and term.';
    }
    if (msg.includes('uq_payments_school_tx_ref_valid')) {
      return 'A valid payment with this transaction reference has already been recorded.';
    }
    if (msg.includes('uq_payments_school_idempotency')) {
      return 'This payment submission was already processed. Please check payment history.';
    }
    if (msg.includes('uq_payments_school_payment_ref')) {
      return 'A payment reference conflict occurred. Please retry recording the payment.';
    }
    if (msg.includes('uq_receipts_school_number_ci') || msg.includes('uq_receipts_school_number')) {
      return 'A receipt number conflict occurred. Please retry generating the receipt.';
    }
    if (msg.includes('uq_receipts_payment')) {
      return 'A receipt has already been issued for this payment.';
    }
    if (msg.includes('fk_students_class_school')) {
      return 'This class cannot be deleted because students are assigned to it.';
    }
    if (msg.includes('Invalid login credentials')) {
      return 'Incorrect email address or password. Please try again.';
    }
    if (msg.includes('User already registered')) {
      return 'An account with this email address already exists.';
    }
    if (msg.includes('uq_staff_invites_pending_email')) {
      return 'A pending invitation already exists for this email address.';
    }
    if (msg.includes('Email not confirmed')) {
      return 'Please verify your email address from the confirmation link before signing in.';
    }
    if (msg.includes('Password should be at least')) {
      return 'Password must be at least 6 characters long.';
    }
    if (msg.includes('New password should be different')) {
      return 'Please choose a new password that differs from your current password.';
    }
    if (msg.includes('row-level security policy')) {
      return 'You do not have permission to perform this action.';
    }
    return msg;
  }
  return fallback;
}
