import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Only contract-signing may provision the client. No browser preflight or CORS.
Deno.serve(async (req) => {
    if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405 })
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    if (!key || req.headers.get('authorization') !== 'Bearer ' + key) {
        return new Response('Forbidden', { status: 403 })
    }

    try {
        const { email, name } = await req.json()

        if (!email) {
            throw new Error('Email is required')
        }

        const normalizedEmail = String(email).trim().toLowerCase()

        // Initialize Supabase with Service Role Key (admin privileges)
        const supabaseAdmin = createClient(
            Deno.env.get('SUPABASE_URL') ?? '',
            Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
        )

        const resolveRecoveryRedirectUrl = (): string => {
            const siteUrl = Deno.env.get('SITE_URL') || 'https://c4marketing.vercel.app'
            return siteUrl.includes('localhost')
                ? 'https://c4marketing.vercel.app/update-password'
                : `${siteUrl}/update-password`
        }

        const parseRateLimitSeconds = (message: string): number | null => {
            const match = (message || '').match(/after\s+(\d+)\s+seconds?/i)
            if (!match) return null
            const seconds = Number(match[1])
            return Number.isFinite(seconds) ? seconds : null
        }

        const sendRecoveryEmail = async (): Promise<{ ok: true } | { ok: false; message: string; retryAfterSeconds: number | null }> => {
            const { error } = await supabaseAdmin.auth.resetPasswordForEmail(normalizedEmail, {
                redirectTo: resolveRecoveryRedirectUrl(),
            })
            if (!error) return { ok: true }
            const message = error.message || 'Failed to send recovery email'
            return {
                ok: false,
                message,
                retryAfterSeconds: parseRateLimitSeconds(message),
            }
        }

        // submit_proposal_acceptance links the selected services to the exact
        // acceptance in the database. An email may belong to several proposals.
        // 1. Check if user already exists in app_users
        const { data: existingUser, error: lookupError } = await supabaseAdmin
            .from('app_users')
            .select('id, email, role')
            .eq('email', normalizedEmail)
            .maybeSingle()

        if (lookupError) throw lookupError
        if (existingUser) {
            // User already exists - just ensure role is 'cliente'
            if (existingUser.role !== 'cliente') {
                return new Response(
                    JSON.stringify({
                        status: 'existing',
                        message: 'User already exists with a different role. No changes made.',
                    }),
                    { headers: { 'Content-Type': 'application/json' } }
                )
            }
            const recovery = await sendRecoveryEmail()
            if (!recovery.ok) {
                return new Response(
                    JSON.stringify({
                        status: 'existing',
                        email_sent: false,
                        error_code: recovery.retryAfterSeconds ? 'over_email_send_rate_limit' : 'email_send_failed',
                        retry_after_seconds: recovery.retryAfterSeconds,
                        message: recovery.retryAfterSeconds
                            ? `Email de recuperação em rate limit. Aguarde ${recovery.retryAfterSeconds}s para tentar novamente.`
                            : `Falha ao enviar email de recuperação: ${recovery.message}`,
                    }),
                    {
                        status: recovery.retryAfterSeconds ? 429 : 502,
                        headers: { 'Content-Type': 'application/json' },
                    }
                )
            }

            return new Response(
                JSON.stringify({
                    status: 'existing',
                    email_sent: true,
                    message: 'Client user already exists. Recovery email resent.',
                }),
                { headers: { 'Content-Type': 'application/json' } }
            )
        }

        // 2. Create user in Supabase Auth (with random password — they'll set it via reset email)
        const tempPassword = crypto.randomUUID() + 'Aa1!' // Ensure it meets password requirements
        const { data: authUser, error: authError } = await supabaseAdmin.auth.admin.createUser({
            email: normalizedEmail,
            password: tempPassword,
            email_confirm: true, // Auto-confirm to avoid double emails
        })

        if (authError) {
            // If user already exists in Auth but not in app_users, handle gracefully
            if (authError.code === 'email_exists' || /already (?:been registered|registered|exists)/i.test(authError.message)) {
                // Keep paginated lookup for accounts that predate the client profile.
                let existingAuthUser: { id: string } | undefined
                for (let page = 1; page <= 10; page++) {
                    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 200 })
                    if (error) throw error
                    existingAuthUser = data.users.find(user => user.email?.toLowerCase() === normalizedEmail)
                    if (existingAuthUser || data.users.length < 200) break
                }

                if (existingAuthUser) {
                    // Insert into app_users with the auth user's ID
                    const { error: profileError } = await supabaseAdmin.from('app_users').insert({
                        id: existingAuthUser.id,
                        email: normalizedEmail,
                        name: name || email.split('@')[0],
                        role: 'cliente',
                    })

                    if (profileError) throw profileError
                    const recovery = await sendRecoveryEmail()
                    if (!recovery.ok) {
                        return new Response(
                            JSON.stringify({
                                status: 'created',
                                email_sent: false,
                                error_code: recovery.retryAfterSeconds ? 'over_email_send_rate_limit' : 'email_send_failed',
                                retry_after_seconds: recovery.retryAfterSeconds,
                                message: recovery.retryAfterSeconds
                                    ? `Conta criada, mas email em rate limit. Aguarde ${recovery.retryAfterSeconds}s para tentar novamente.`
                                    : `Conta criada, mas falha ao enviar email: ${recovery.message}`,
                            }),
                            {
                                status: recovery.retryAfterSeconds ? 429 : 502,
                                headers: { 'Content-Type': 'application/json' },
                            }
                        )
                    }

                    return new Response(
                        JSON.stringify({
                            status: 'created',
                            email_sent: true,
                            message: 'Client profile created. Recovery email sent.',
                        }),
                        { headers: { 'Content-Type': 'application/json' } }
                    )
                }
            }
            throw authError
        }

        // 3. Insert into app_users with role 'cliente'
        const { error: dbError } = await supabaseAdmin.from('app_users').insert({
            id: authUser.user.id,
            email: normalizedEmail,
            name: name || email.split('@')[0],
            role: 'cliente',
        })

        if (dbError) throw dbError

        const recovery = await sendRecoveryEmail()
        if (!recovery.ok) {
            return new Response(
                JSON.stringify({
                    status: 'created',
                    email_sent: false,
                    error_code: recovery.retryAfterSeconds ? 'over_email_send_rate_limit' : 'email_send_failed',
                    retry_after_seconds: recovery.retryAfterSeconds,
                    message: recovery.retryAfterSeconds
                        ? `Conta criada, mas email em rate limit. Aguarde ${recovery.retryAfterSeconds}s para tentar novamente.`
                        : `Conta criada, mas falha ao enviar email: ${recovery.message}`,
                }),
                {
                    status: recovery.retryAfterSeconds ? 429 : 502,
                    headers: { 'Content-Type': 'application/json' },
                }
            )
        }

        return new Response(
            JSON.stringify({
                status: 'created',
                email_sent: true,
                message: 'Client user created/verified. Recovery email sent.',
            }),
            { headers: { 'Content-Type': 'application/json' } }
        )

    } catch (error) {
        console.error('Error in create-client-user:', error)
        return new Response(
            JSON.stringify({ error: error instanceof Error ? error.message : 'Erro ao criar a conta do cliente.' }),
            {
                status: 400,
                headers: { 'Content-Type': 'application/json' },
            }
        )
    }
})
