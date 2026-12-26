'use server'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'

/** Admino teisę tikrina pati DB funkcija. */
export async function setErrorStatus(form: FormData): Promise<void> {
  const fp = String(form.get('fp') ?? ''), status = String(form.get('status') ?? '')
  if (!/^[0-9a-f]{32}$/.test(fp) || !['new', 'resolved', 'ignored'].includes(status)) return
  const supabase = await createClient()
  await supabase.rpc('rvn_admin_error_status', { p_fp: fp, p_status: status })
  revalidatePath('/admin/errors')
}
