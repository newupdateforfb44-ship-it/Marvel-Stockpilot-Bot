// services/deployGuide/envKnowledge.js — what an environment variable means and where to get it.
//
// Plain lookup rules (exact names, then name patterns, then generic suffixes).
// No AI, no network. First matching rule wins, so specific rules go first.

// generate: formats the UI can create locally (never sent anywhere)
//   hex32  -> 64 hex chars (32 random bytes)
//   b64-32 -> base64 of 32 random bytes
//   uuid   -> random UUID
//   password -> 24 random letters/digits
const SECRET_GEN = ['hex32', 'b64-32'];

const R = (test, info) => ({ test, ...info });

const RULES = [
  // ---------- Databases ----------
  R(/^(MONGO(DB)?_?(URI|URL)|MONGODB_CONNECTION_STRING|MONGO_CONNECTION_STRING|DB_URI|DATABASE_URI)$/, {
    group: 'Database', type: 'url', secret: true,
    title: 'MongoDB connection string',
    desc: 'Tells the app which MongoDB database to use.',
    how: 'Create a free cluster at mongodb.com/atlas. Database Access: add a user + password. Network Access: allow 0.0.0.0/0 (hosts use changing IPs). Then Connect > Drivers and copy the mongodb+srv:// string, replacing <password> with your user password.',
    example: 'mongodb+srv://user:password@cluster0.abcde.mongodb.net/myapp',
  }),
  R(/^(DATABASE_URL|POSTGRES(QL)?_(URL|URI)|PG_(URL|URI)|DB_URL|MYSQL_(URL|URI)|DATABASE_CONNECTION_STRING)$/, {
    group: 'Database', type: 'url', secret: true,
    title: 'Database connection URL',
    desc: 'Tells the app which SQL database (Postgres / MySQL) to use.',
    how: 'Create a database at a provider (Neon, Supabase, Railway, Render Postgres, PlanetScale...) and copy its connection string. Use the one for apps/"pooled" if offered.',
    example: 'postgresql://user:password@host:5432/dbname',
  }),
  R(/^(DB|DATABASE|MYSQL|PG|POSTGRES(QL)?)_?HOST(NAME)?$/, {
    group: 'Database', type: 'text', title: 'Database host', desc: 'Server address of your database.',
    how: 'Shown on your database provider\'s dashboard (looks like db.example.com). Not "localhost" once hosted.',
  }),
  R(/^(DB|DATABASE|MYSQL|PG|POSTGRES(QL)?)_?(USER|USERNAME)$/, {
    group: 'Database', type: 'text', title: 'Database user', desc: 'Database login name.', how: 'Created with the database on your provider.',
  }),
  R(/^(DB|DATABASE|MYSQL|PG|POSTGRES(QL)?)_?(PASSWORD|PASS|PWD)$/, {
    group: 'Database', type: 'secret', secret: true, title: 'Database password', desc: 'Database login password.', how: 'Set when you create the database user.',
  }),
  R(/^(DB|DATABASE|MYSQL|PG|POSTGRES(QL)?)_?(NAME|DB)$/, {
    group: 'Database', type: 'text', title: 'Database name', desc: 'Name of the database inside the server.', how: 'The name you gave the database when creating it.',
  }),
  R(/^(DB|DATABASE|MYSQL|PG|POSTGRES(QL)?)_?PORT$/, {
    group: 'Database', type: 'number', title: 'Database port', desc: 'Port of the database server.', how: 'Usually 5432 (Postgres) or 3306 (MySQL); your provider shows it.',
  }),
  R(/^REDIS_(URL|URI)$/, {
    group: 'Database', type: 'url', secret: true, title: 'Redis connection URL',
    desc: 'Tells the app which Redis server to use.',
    how: 'Create a Redis at Upstash, Redis Cloud, Railway or Render Key Value and copy the redis:// (or rediss://) URL.',
    example: 'rediss://default:password@host:6379',
  }),
  R(/^UPSTASH_REDIS_REST_URL$/, {
    group: 'Database', type: 'url', title: 'Upstash Redis REST URL', desc: 'Address of your Upstash database.',
    how: 'console.upstash.com > your database > REST API section > UPSTASH_REDIS_REST_URL.', example: 'https://xxxx.upstash.io',
  }),
  R(/^UPSTASH_REDIS_REST_TOKEN$/, {
    group: 'Database', type: 'secret', secret: true, title: 'Upstash Redis REST token', desc: 'Password for your Upstash database.',
    how: 'console.upstash.com > your database > REST API section > UPSTASH_REDIS_REST_TOKEN.',
  }),
  R(/^SUPABASE_URL$/, { group: 'Database', type: 'url', title: 'Supabase project URL', desc: 'Address of your Supabase project.', how: 'supabase.com > your project > Settings > API > Project URL.', example: 'https://abcd.supabase.co' }),
  R(/^SUPABASE_(ANON|PUBLIC)_KEY$/, { group: 'Database', type: 'secret', title: 'Supabase anon key', desc: 'Public key for browser access (limited by your row rules).', how: 'Supabase > Settings > API > anon public key.' }),
  R(/^SUPABASE_(SERVICE_ROLE|SERVICE|SECRET)_KEY$/, { group: 'Database', type: 'secret', secret: true, title: 'Supabase service role key', desc: 'Full-access key. Server only, never in frontend code.', how: 'Supabase > Settings > API > service_role key.' }),
  R(/^(FIREBASE_SERVICE_ACCOUNT|FIREBASE_CREDENTIALS|GOOGLE_APPLICATION_CREDENTIALS|FIREBASE_PRIVATE_KEY)$/, {
    group: 'Database', type: 'secret', secret: true, title: 'Firebase / Google service account',
    desc: 'Credentials that let your server use Firebase or Google Cloud.',
    how: 'Firebase console > Project settings > Service accounts > Generate new private key. Hosts have no file system for this, so paste the JSON contents (as one line) into the variable, or the single field the code asks for.',
  }),

  // ---------- Secrets the user makes up ----------
  R(/^(ENCRYPTION_KEY|ENCRYPT_KEY|CRYPTO_KEY|MASTER_KEY|DATA_KEY)$/, {
    group: 'Secrets', type: 'secret', secret: true, generate: ['b64-32', 'hex32'],
    title: 'Encryption key',
    desc: 'Key used to encrypt data stored by the app (saved API keys, tokens...).',
    how: 'Make your own and KEEP IT: if you lose or change it, data already encrypted becomes unreadable. Check how the code reads it: "base64" means use the base64 button, "hex" means the hex button.',
  }),
  R(/^(JWT_?(SECRET|KEY|SECRET_KEY)|ACCESS_TOKEN_SECRET|REFRESH_TOKEN_SECRET|SESSION_?SECRET|COOKIE_?SECRET|APP_?SECRET|AUTH_?SECRET|NEXTAUTH_SECRET|SECRET_KEY|SECRET_KEY_BASE|SIGNING_KEY|TOKEN_SECRET|PASSPORT_SECRET)$/, {
    group: 'Secrets', type: 'secret', secret: true, generate: SECRET_GEN,
    title: 'Login / session secret',
    desc: 'Random string used to sign logins and sessions.',
    how: 'You make it up: any long random string. Use Generate. Keep the same value between deploys, otherwise everyone gets logged out.',
  }),
  R(/^(TELEGRAM_)?WEBHOOK_SECRET(_TOKEN)?$/, {
    group: 'Secrets', type: 'secret', secret: true, generate: ['hex32'],
    title: 'Webhook secret', desc: 'Random string that proves incoming webhook calls are really from the sender.',
    how: 'You make it up (letters, digits, - and _ only for Telegram). Use Generate. If another service also asks for it, give it the same value.',
  }),
  R(/^(WORKER|INTERNAL|API|SHARED|CRON|SERVICE|CALLBACK|BRIDGE)_SECRET$|^(WORKER|INTERNAL|CRON)_(KEY|TOKEN)$/, {
    group: 'Secrets', type: 'secret', secret: true, generate: SECRET_GEN,
    title: 'Shared secret between services',
    desc: 'Password two parts of your system use to trust each other.',
    how: 'You make it up. Use Generate, then put the EXACT same value on every service that lists this variable.',
  }),
  R(/^ADMIN_(PASSWORD|PASS|PWD|SECRET|KEY|TOKEN)$/, {
    group: 'Login', type: 'secret', secret: true, generate: ['password'],
    title: 'Admin password', desc: 'Password for the admin account/panel.', how: 'You choose it. Use a long unique one (Generate makes a strong one). Save it somewhere safe.',
  }),
  R(/^ADMIN_(EMAIL|USERNAME|USER|LOGIN)$/, { group: 'Login', type: 'text', title: 'Admin login name / email', desc: 'Name or email of the admin account.', how: 'You choose it.' }),

  // ---------- Telegram / Discord ----------
  R(/^((TELEGRAM|TG)_?(BOT_?)?(API_?)?TOKEN|BOT_TOKEN|TELEGRAM_TOKEN|API_TOKEN|BOT_API_TOKEN)$/, {
    group: 'Telegram', type: 'secret', secret: true, title: 'Telegram bot token',
    desc: 'Password for your Telegram bot.',
    how: 'In Telegram open @BotFather > /newbot and copy the token (looks like 123456789:AA...). For an existing bot use /mybots > your bot > API Token. Only ONE running copy of a bot can use a token: stop it on your computer before hosting it, or you get "409 Conflict".',
    example: '123456789:AAHxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
  }),
  R(/^(ADMIN|OWNER|SUPERUSER|MANAGER)_?(TELEGRAM_)?(CHAT_)?IDS?$|^(ADMINS|OWNERS|ADMIN_USERS)$/, {
    group: 'Telegram', type: 'text', title: 'Admin Telegram ID(s)',
    desc: 'Numeric Telegram user ID(s) allowed to use admin commands.',
    how: 'Message @userinfobot in Telegram and copy the number it replies with. For several admins separate them with commas.',
    example: '123456789',
  }),
  R(/^(TELEGRAM_|TG_)?(CHAT_ID|CHANNEL_ID|GROUP_ID|LOG_CHANNEL|LOG_CHAT_ID|NOTIFY_CHAT_ID|CHANNEL_USERNAME)$/, {
    group: 'Telegram', type: 'text', title: 'Telegram chat / channel ID',
    desc: 'The chat or channel the bot sends to.',
    how: 'Add your bot to the channel/group as admin, then get the ID from @userinfobot / @RawDataBot (channels look like -1001234567890).',
  }),
  R(/^(TELEGRAM_)?API_ID$/, { group: 'Telegram', type: 'text', title: 'Telegram API ID', desc: 'Used by user-account libraries (Telethon, Pyrogram).', how: 'my.telegram.org > API development tools > create an app > api_id.' }),
  R(/^(TELEGRAM_)?API_HASH$/, { group: 'Telegram', type: 'secret', secret: true, title: 'Telegram API hash', desc: 'Used by user-account libraries (Telethon, Pyrogram).', how: 'my.telegram.org > API development tools > api_hash.' }),
  R(/^TELEGRAM_(SESSION|STRING_SESSION)$|^(SESSION_STRING|STRING_SESSION)$/, { group: 'Telegram', type: 'secret', secret: true, title: 'Telegram session string', desc: 'Saved login of a Telegram user account.', how: 'Generated once on your computer with the library\'s session-string script. Treat it like a password: it is full access to that account.' }),
  R(/^DISCORD_?(BOT_?)?TOKEN$/, { group: 'Discord', type: 'secret', secret: true, title: 'Discord bot token', desc: 'Password for your Discord bot.', how: 'discord.com/developers/applications > your app > Bot > Reset Token.' }),
  R(/^DISCORD_(CLIENT|APPLICATION)_ID$|^(CLIENT_ID|APPLICATION_ID)$/, { group: 'Discord', type: 'text', title: 'Application / client ID', desc: 'Public ID of the app.', how: 'Shown on the provider\'s developer page for your app (General Information).' }),
  R(/^(DISCORD_)?GUILD_ID$/, { group: 'Discord', type: 'text', title: 'Discord server ID', desc: 'Server the bot works in.', how: 'Discord > Settings > Advanced > Developer Mode on, then right-click the server > Copy Server ID.' }),

  // ---------- AI providers ----------
  R(/^OPENAI_API_KEY$/, { group: 'AI', type: 'secret', secret: true, title: 'OpenAI API key', desc: 'Lets the app call OpenAI models.', how: 'platform.openai.com > API keys > Create new secret key. Needs billing credit.', example: 'sk-...' }),
  R(/^ANTHROPIC_API_KEY$/, { group: 'AI', type: 'secret', secret: true, title: 'Anthropic API key', desc: 'Lets the app call Claude models.', how: 'console.anthropic.com > API keys > Create key.', example: 'sk-ant-...' }),
  R(/^GROQ_API_KEY$/, { group: 'AI', type: 'secret', secret: true, title: 'Groq API key', desc: 'Lets the app call models on Groq.', how: 'console.groq.com/keys > Create API Key.', example: 'gsk_...' }),
  R(/^(GEMINI_API_KEY|GOOGLE_API_KEY|GOOGLE_AI_KEY|GOOGLE_GENAI_API_KEY)$/, { group: 'AI', type: 'secret', secret: true, title: 'Google Gemini API key', desc: 'Lets the app call Gemini models.', how: 'aistudio.google.com/apikey > Create API key.' }),
  R(/^OPENROUTER_API_KEY$/, { group: 'AI', type: 'secret', secret: true, title: 'OpenRouter API key', desc: 'Lets the app call many models through OpenRouter.', how: 'openrouter.ai/keys > Create key.' }),
  R(/^(HF_TOKEN|HUGGING_?FACE_(API_)?(KEY|TOKEN))$/, { group: 'AI', type: 'secret', secret: true, title: 'Hugging Face token', desc: 'Lets the app use Hugging Face models.', how: 'huggingface.co/settings/tokens > New token.' }),
  R(/^[A-Z0-9_]*(AI|LLM|GPT|GROQ|OPENAI|CLAUDE|GEMINI)_?MODEL(_NAME)?$|^MODEL(_NAME)?$/, { group: 'AI', type: 'text', title: 'AI model name', desc: 'Which model the app asks for.', how: 'A model id from your provider\'s model list. If unsure keep the value from .env.example.' }),

  // ---------- Payments ----------
  R(/^STRIPE_(SECRET_KEY|API_KEY|KEY)$/, { group: 'Payments', type: 'secret', secret: true, title: 'Stripe secret key', desc: 'Lets the server create payments.', how: 'dashboard.stripe.com > Developers > API keys > Secret key. Use the sk_test_ key while testing, sk_live_ for real money.', example: 'sk_test_...' }),
  R(/^STRIPE_(PUBLISHABLE_KEY|PUBLIC_KEY)$|^(VITE|NEXT_PUBLIC|REACT_APP)_STRIPE_.*KEY$/, { group: 'Payments', type: 'text', title: 'Stripe publishable key', desc: 'Public key used in the browser.', how: 'dashboard.stripe.com > Developers > API keys > Publishable key.', example: 'pk_test_...' }),
  R(/^STRIPE_WEBHOOK_SECRET$/, { group: 'Payments', type: 'secret', secret: true, title: 'Stripe webhook signing secret', desc: 'Verifies events really come from Stripe.', how: 'Needs your LIVE URL first: Stripe > Developers > Webhooks > Add endpoint (https://your-site/your-webhook-path) > reveal Signing secret (whsec_...).', example: 'whsec_...' }),
  R(/^PAYSTACK_(SECRET_KEY|SECRET|KEY)$/, { group: 'Payments', type: 'secret', secret: true, title: 'Paystack secret key', desc: 'Lets the server verify payments.', how: 'dashboard.paystack.com > Settings > API Keys & Webhooks > Secret key (sk_test_ for testing, sk_live_ for real).' }),
  R(/^PAYSTACK_PUBLIC_KEY$/, { group: 'Payments', type: 'text', title: 'Paystack public key', desc: 'Public key used in the browser.', how: 'Paystack > Settings > API Keys & Webhooks > Public key.' }),
  R(/^(FLW|FLUTTERWAVE)_(SECRET_KEY|SECRET|SEC_KEY)$/, { group: 'Payments', type: 'secret', secret: true, title: 'Flutterwave secret key', desc: 'Lets the server create/verify Flutterwave payments and virtual accounts.', how: 'dashboard.flutterwave.com > Settings > API keys > Secret key. Use test keys (FLWSECK_TEST-...) first, then live.' }),
  R(/^(FLW|FLUTTERWAVE)_(PUBLIC_KEY|PUB_KEY)$/, { group: 'Payments', type: 'text', title: 'Flutterwave public key', desc: 'Public key for the browser checkout.', how: 'Flutterwave > Settings > API keys > Public key.' }),
  R(/^(FLW|FLUTTERWAVE)_ENCRYPTION_KEY$/, { group: 'Payments', type: 'secret', secret: true, title: 'Flutterwave encryption key', desc: 'Used to encrypt card/charge payloads.', how: 'Flutterwave > Settings > API keys > Encryption key.' }),
  R(/^(FLW|FLUTTERWAVE)_(SECRET_HASH|WEBHOOK_HASH|HASH|WEBHOOK_SECRET)$/, { group: 'Payments', type: 'secret', secret: true, generate: ['hex32'], title: 'Flutterwave webhook secret hash', desc: 'Lets the app confirm webhook calls are from Flutterwave.', how: 'You choose it. Flutterwave > Settings > Webhooks: put the same value in "Secret hash", and set the webhook URL to your LIVE site\'s webhook path.' }),
  R(/^PAYPAL_CLIENT_ID$/, { group: 'Payments', type: 'text', title: 'PayPal client ID', desc: 'Identifies your PayPal app.', how: 'developer.paypal.com > Apps & Credentials > your app.' }),
  R(/^PAYPAL_(CLIENT_SECRET|SECRET)$/, { group: 'Payments', type: 'secret', secret: true, title: 'PayPal client secret', desc: 'Password for your PayPal app.', how: 'developer.paypal.com > Apps & Credentials > your app > Secret.' }),

  // ---------- Email ----------
  R(/^RESEND_API_KEY$/, { group: 'Email', type: 'secret', secret: true, title: 'Resend API key', desc: 'Lets the app send email through Resend.', how: 'resend.com > API Keys > Create. To send from your own address, verify your domain in Resend > Domains first.', example: 're_...' }),
  R(/^SENDGRID_API_KEY$/, { group: 'Email', type: 'secret', secret: true, title: 'SendGrid API key', desc: 'Lets the app send email through SendGrid.', how: 'app.sendgrid.com > Settings > API Keys > Create API Key. Verify a sender first.', example: 'SG....' }),
  R(/^(MAILGUN|BREVO|SENDINBLUE|POSTMARK|MAILJET)_(API_)?(KEY|TOKEN|SECRET)$/, { group: 'Email', type: 'secret', secret: true, title: 'Email service API key', desc: 'Lets the app send email through that service.', how: 'Provider dashboard > API keys / SMTP & API.' }),
  R(/^(SMTP|MAIL|EMAIL)_?(HOST|SERVER)$/, { group: 'Email', type: 'text', title: 'SMTP server', desc: 'Mail server the app sends through.', how: 'From your email provider (Gmail: smtp.gmail.com). Note: some free hosts block SMTP ports, so an HTTP email API like Resend is safer there.', example: 'smtp.gmail.com' }),
  R(/^(SMTP|MAIL|EMAIL)_?PORT$/, { group: 'Email', type: 'number', title: 'SMTP port', desc: 'Port of the mail server.', how: '465 (SSL) or 587 (STARTTLS) usually.', example: '587' }),
  R(/^(SMTP|MAIL|EMAIL)_?SECURE$/, { group: 'Email', type: 'bool', title: 'SMTP secure flag', desc: 'true for port 465, false for 587.', how: 'true or false.' }),
  R(/^(SMTP|MAIL|EMAIL)_?(USER|USERNAME|LOGIN)$|^EMAIL_ADDRESS$|^GMAIL_USER$/, { group: 'Email', type: 'text', title: 'Email account (login)', desc: 'Mailbox the app logs in to.', how: 'The email address / SMTP username from your provider.' }),
  R(/^(SMTP|MAIL|EMAIL)_?(PASS|PASSWORD|PWD)$|^GMAIL_(APP_)?PASSWORD$/, { group: 'Email', type: 'secret', secret: true, title: 'Email password / app password', desc: 'Password for that mailbox.', how: 'For Gmail you MUST use an App Password (Google Account > Security > 2-Step Verification on > App passwords), not your normal password.' }),
  R(/^(EMAIL_FROM|MAIL_FROM|FROM_EMAIL|SENDER_EMAIL|EMAIL_SENDER|SUPPORT_EMAIL|CONTACT_EMAIL)$/, { group: 'Email', type: 'text', title: 'From / contact email', desc: 'Address emails are sent from or shown to users.', how: 'An address you own. With Resend/SendGrid it must be on a domain you verified there.', example: 'Your App <no-reply@yourdomain.com>' }),

  // ---------- Storage / cloud ----------
  R(/^CLOUDINARY_URL$/, { group: 'Storage', type: 'secret', secret: true, title: 'Cloudinary URL', desc: 'One-line credentials for image/file storage.', how: 'cloudinary.com > Console > Dashboard > API Keys > "API environment variable".', example: 'cloudinary://key:secret@cloudname' }),
  R(/^CLOUDINARY_(CLOUD_NAME|NAME)$|^CLOUD_NAME$/, { group: 'Storage', type: 'text', title: 'Cloudinary cloud name', desc: 'Name of your Cloudinary account.', how: 'Cloudinary Console > Dashboard.' }),
  R(/^CLOUDINARY_API_KEY$/, { group: 'Storage', type: 'text', title: 'Cloudinary API key', desc: 'Identifies your Cloudinary account.', how: 'Cloudinary Console > Dashboard > API Keys.' }),
  R(/^CLOUDINARY_API_SECRET$/, { group: 'Storage', type: 'secret', secret: true, title: 'Cloudinary API secret', desc: 'Password for your Cloudinary account.', how: 'Cloudinary Console > Dashboard > API Keys.' }),
  R(/^AWS_ACCESS_KEY_ID$|^(S3|R2)_ACCESS_KEY(_ID)?$/, { group: 'Storage', type: 'text', title: 'Storage access key ID', desc: 'Identifies the storage user.', how: 'AWS: IAM > Users > Security credentials > Create access key. R2: Cloudflare > R2 > Manage API tokens.' }),
  R(/^AWS_SECRET_ACCESS_KEY$|^(S3|R2)_SECRET(_ACCESS)?_KEY$/, { group: 'Storage', type: 'secret', secret: true, title: 'Storage secret key', desc: 'Password for the storage user.', how: 'Shown once when you create the access key.' }),
  R(/^(AWS_)?(REGION|DEFAULT_REGION)$|^AWS_DEFAULT_REGION$/, { group: 'Storage', type: 'text', title: 'Cloud region', desc: 'Region of the bucket.', how: 'Where you created the bucket.', example: 'us-east-1' }),
  R(/^(AWS_|S3_|R2_)?(S3_)?BUCKET(_NAME)?$/, { group: 'Storage', type: 'text', title: 'Bucket name', desc: 'Storage bucket for uploads.', how: 'Name of the bucket you created.' }),

  // ---------- Login providers ----------
  R(/^(GOOGLE|GOOGLE_OAUTH|GOOGLE_AUTH)_CLIENT_ID$|^GOOGLE_ID$/, {
    group: 'Login', type: 'text', title: 'Google sign-in client ID', desc: 'Lets users sign in with Google.',
    how: 'console.cloud.google.com > APIs & Services > Credentials > Create credentials > OAuth client ID (Web). Then add your LIVE site to "Authorized JavaScript origins" and the callback path from the code to "Authorized redirect URIs". You can only do that after you know your live URL.',
    example: '1234567890-abc.apps.googleusercontent.com',
  }),
  R(/^(GOOGLE|GOOGLE_OAUTH|GOOGLE_AUTH)_CLIENT_SECRET$|^GOOGLE_SECRET$/, { group: 'Login', type: 'secret', secret: true, title: 'Google sign-in client secret', desc: 'Password of your Google OAuth app.', how: 'Same page as the client ID (Credentials > your OAuth client).' }),
  R(/^(GITHUB|FACEBOOK|TWITTER|DISCORD|LINKEDIN|APPLE)_(CLIENT_ID|APP_ID)$/, { group: 'Login', type: 'text', title: 'Social login client ID', desc: 'Lets users sign in with that service.', how: 'Create an OAuth app in that service\'s developer settings; set the callback URL to your LIVE site\'s callback path.' }),
  R(/^(GITHUB|FACEBOOK|TWITTER|DISCORD|LINKEDIN|APPLE)_(CLIENT_SECRET|APP_SECRET)$/, { group: 'Login', type: 'secret', secret: true, title: 'Social login client secret', desc: 'Password of that OAuth app.', how: 'Same developer page as the client ID.' }),
  R(/^(GITHUB_TOKEN|GH_TOKEN|GITHUB_PAT)$/, { group: 'Login', type: 'secret', secret: true, title: 'GitHub token', desc: 'Lets the app call GitHub as you.', how: 'github.com/settings/tokens > generate a token with only the scopes the app needs.' }),
  R(/(CALLBACK|REDIRECT)_(URL|URI)$/, { group: 'URLs', type: 'url', title: 'OAuth callback / redirect URL', desc: 'Full address the login provider sends users back to.', how: 'Your LIVE site address + the callback path used in the code. It must match EXACTLY what you registered with the provider (Google, GitHub...).' }),
  R(/^(RECAPTCHA|HCAPTCHA|TURNSTILE)_?(SITE_?KEY)$/, { group: 'Login', type: 'text', title: 'CAPTCHA site key', desc: 'Public key for the CAPTCHA widget.', how: 'Provider dashboard (google.com/recaptcha/admin, hCaptcha, Cloudflare Turnstile).' }),
  R(/^(RECAPTCHA|HCAPTCHA|TURNSTILE)_?(SECRET(_KEY)?)$/, { group: 'Login', type: 'secret', secret: true, title: 'CAPTCHA secret key', desc: 'Server key to verify CAPTCHA answers.', how: 'Same dashboard as the site key.' }),

  // ---------- SMS / misc services ----------
  R(/^TWILIO_ACCOUNT_SID$/, { group: 'Other', type: 'text', title: 'Twilio account SID', desc: 'Identifies your Twilio account.', how: 'console.twilio.com dashboard.' }),
  R(/^TWILIO_AUTH_TOKEN$/, { group: 'Other', type: 'secret', secret: true, title: 'Twilio auth token', desc: 'Password for your Twilio account.', how: 'console.twilio.com dashboard.' }),
  R(/^SENTRY_DSN$/, { group: 'Other', type: 'url', title: 'Sentry DSN', desc: 'Where error reports are sent (optional).', how: 'sentry.io > your project > Settings > Client Keys (DSN).' }),
  R(/^VAPID_(PUBLIC|PRIVATE)_KEY$/, { group: 'Other', type: 'secret', secret: true, title: 'Web-push (VAPID) key', desc: 'Keys for browser push notifications.', how: 'Generate a pair once: npx web-push generate-vapid-keys. Public goes to the browser, private stays on the server.' }),

  // ---------- URLs (you only know these after the first deploy) ----------
  R(/^(FRONTEND|CLIENT|WEB|WEBAPP|WEB_APP|APP|SITE|PUBLIC|BASE|DOMAIN|HOST|WEBSITE|ORIGIN)_?(URL|URI|ORIGIN|DOMAIN)$|^(WEBAPP_URL|BASE_URL|SITE_URL|APP_URL|PUBLIC_URL|FRONTEND_ORIGIN)$/, {
    group: 'URLs', type: 'url', title: 'Your site\'s public address',
    desc: 'The live web address of your site (used for links, redirects and CORS).',
    how: 'You only know it after the first deploy: deploy once, copy the address the host gives you (or your custom domain), set this variable, then redeploy. Use https:// and NO trailing slash.',
    example: 'https://your-app.onrender.com',
  }),
  R(/^(BACKEND|API|SERVER|PUBLIC_BACKEND|PUBLIC_API|BOT|WORKER)_?(URL|URI|BASE_URL|ENDPOINT|HOST)$|^(VITE|REACT_APP|NEXT_PUBLIC|NUXT_PUBLIC|PUBLIC)_(API|BACKEND|SERVER)_?(URL|BASE_URL|ENDPOINT)$|^API_BASE(_URL)?$/, {
    group: 'URLs', type: 'url', title: 'Backend / API address',
    desc: 'Where the backend (or another service of yours) lives.',
    how: 'The https:// address of that service after IT is deployed (no trailing slash). Deploy the backend first, copy its address, then put it here. For frontends this is baked in at build time, so redeploy the frontend after changing it.',
    example: 'https://your-api.onrender.com',
  }),
  R(/^(CORS_ORIGINS?|ALLOWED_ORIGINS?|TRUSTED_ORIGINS?|CLIENT_ORIGIN)$/, {
    group: 'URLs', type: 'url', title: 'Allowed website origin(s) (CORS)',
    desc: 'Which website is allowed to call your backend from the browser.',
    how: 'Your frontend\'s address, https:// with NO trailing slash. Several are separated by commas. A trailing "/" breaks CORS.',
  }),

  // ---------- Common config ----------
  R(/^NODE_ENV$/, { group: 'Other', type: 'text', title: 'Environment mode', desc: 'Tells Node to run in production mode.', how: 'Set to production.', example: 'production', defaultValue: 'production', optionalHint: true }),
  R(/^(FLASK_ENV|APP_ENV|ENVIRONMENT|ENV)$/, { group: 'Other', type: 'text', title: 'Environment mode', desc: 'Tells the app it is live.', how: 'Set to production.', example: 'production', defaultValue: 'production', optionalHint: true }),
  R(/^(FLASK_DEBUG|DEBUG)$/, { group: 'Other', type: 'bool', title: 'Debug mode', desc: 'Extra logging / error pages. Must be off when live.', how: 'false (or leave unset).', defaultValue: 'false', optionalHint: true }),
  R(/^(TZ|TIMEZONE)$/, { group: 'Other', type: 'text', title: 'Time zone', desc: 'Time zone the app uses for dates and schedules.', how: 'An IANA name such as Africa/Lagos or America/New_York.', example: 'Africa/Lagos', optionalHint: true }),
  R(/^LOG_LEVEL$/, { group: 'Other', type: 'text', title: 'Log level', desc: 'How much the app logs.', how: 'info is a good default.', example: 'info', defaultValue: 'info', optionalHint: true }),
];

// Names the host provides itself or that are part of the operating system.
const PLATFORM_EXACT = new Set(['PORT', 'RENDER', 'DYNO', 'CI', 'VERCEL', 'NETLIFY', 'K_SERVICE', 'WEBSITE_HOSTNAME']);
const PLATFORM_PREFIX = /^(RENDER_|RAILWAY_|VERCEL_|NETLIFY_|FLY_|HEROKU_|KOYEB_|CF_PAGES|GITHUB_(ACTIONS|REPOSITORY|SHA|REF|RUN|WORKSPACE|EVENT)|NEXT_RUNTIME|NEXT_PHASE)/;
const SYSTEM_EXACT = new Set([
  'PATH', 'HOME', 'PWD', 'OLDPWD', 'USER', 'USERNAME', 'LOGNAME', 'SHELL', 'LANG', 'LC_ALL', 'TERM', 'TMPDIR', 'TEMP', 'TMP',
  'HOSTNAME', 'COMPUTERNAME', 'APPDATA', 'LOCALAPPDATA', 'USERPROFILE', 'EDITOR', 'DISPLAY', 'VIRTUAL_ENV', 'NODE_PATH',
  'PYTHONPATH', 'PYTHONUNBUFFERED', 'PYTHONDONTWRITEBYTECODE', 'SHLVL', '_', 'INIT_CWD', 'NODE_OPTIONS', 'NODE', 'PROGRAMFILES',
  'DJANGO_SETTINGS_MODULE', 'FLASK_APP', 'NODE_TLS_REJECT_UNAUTHORIZED', 'FORCE_COLOR', 'NO_COLOR', 'COLORTERM',
]);

function isSystemVar(name) {
  return SYSTEM_EXACT.has(name) || /^npm_/i.test(name);
}
function isPlatformVar(name) {
  return PLATFORM_EXACT.has(name) || PLATFORM_PREFIX.test(name);
}

// Variables that end up inside the browser bundle (anyone can read them).
function isPublicBuildVar(name) {
  return /^(VITE_|REACT_APP_|NEXT_PUBLIC_|NUXT_PUBLIC_|PUBLIC_|GATSBY_|EXPO_PUBLIC_|VUE_APP_)/.test(name);
}

function prettyPrefix(name) {
  const first = name.split('_')[0];
  if (!first || first.length < 2) return null;
  const skip = new Set(['API', 'APP', 'APPLICATION', 'AUTH', 'SECRET', 'PRIVATE', 'PUBLIC', 'ACCESS', 'CLIENT', 'SERVER', 'BASE', 'DEFAULT', 'MAIN', 'THE', 'MY', 'VITE', 'REACT', 'NEXT', 'NUXT']);
  if (skip.has(first)) return null;
  return first.charAt(0) + first.slice(1).toLowerCase();
}

function generic(name) {
  const who = prettyPrefix(name);
  const from = who ? `your ${who} account / dashboard` : 'the service this belongs to';
  if (/(PRIVATE_KEY)$/.test(name)) return { group: 'Secrets', type: 'secret', secret: true, title: 'Private key', desc: 'A private key the app uses to sign or decrypt.', how: `Generated in ${from}. Multi-line keys: paste with \\n in place of line breaks if the host only allows one line.` };
  if (/(SECRET|CLIENT_SECRET)$/.test(name)) return { group: 'Secrets', type: 'secret', secret: true, title: 'Secret', desc: 'A secret value.', how: `If it belongs to a service, copy it from ${from} (API / developer settings). If the app uses it only to sign things itself, make up a long random string.`, generate: SECRET_GEN };
  if (/(API_?KEY|ACCESS_?KEY|_KEY)$/.test(name)) return { group: 'Secrets', type: 'secret', secret: true, title: 'API key', desc: 'Key that lets the app use an outside service.', how: `Copy it from ${from}: look for "API", "Developer" or "Keys" in the settings.` };
  if (/(TOKEN|API_?TOKEN)$/.test(name)) return { group: 'Secrets', type: 'secret', secret: true, title: 'Access token', desc: 'Token that lets the app use an outside service.', how: `Copy it from ${from}: look for "API", "Developer" or "Tokens" in the settings.` };
  if (/(PASSWORD|PASS|PWD|PASSCODE)$/.test(name)) return { group: 'Secrets', type: 'secret', secret: true, title: 'Password', desc: 'A password the app uses.', how: 'The password of the account/service it belongs to, or one you choose (Generate makes a strong one).', generate: ['password'] };
  if (/(URL|URI|ENDPOINT|BASE_URL|WEBHOOK)$/.test(name)) return { group: 'URLs', type: 'url', title: 'Web address', desc: 'An address the app connects to or uses.', how: 'Full address starting with https://. If it is YOUR site/service, you will know it after the first deploy.' };
  if (/(HOST|HOSTNAME|SERVER|DOMAIN)$/.test(name)) return { group: 'Other', type: 'text', title: 'Host name', desc: 'Server address.', how: 'From the service this belongs to. Not "localhost" once hosted (unless the app listens on 0.0.0.0).' };
  if (/(CLIENT_ID|APP_ID|ACCOUNT_ID|PROJECT_ID|USER_ID|_ID)$/.test(name)) return { group: 'Other', type: 'text', title: 'ID', desc: 'An identifier.', how: `Shown in ${from}.` };
  if (/(EMAIL|MAIL)$/.test(name)) return { group: 'Email', type: 'text', title: 'Email address', desc: 'An email address.', how: 'The address to use.' };
  if (/(USER|USERNAME|LOGIN)$/.test(name)) return { group: 'Other', type: 'text', title: 'Username', desc: 'A login name.', how: 'The login name of the account/service.' };
  if (/(PORT)$/.test(name)) return { group: 'Other', type: 'number', title: 'Port', desc: 'A network port number.', how: 'Whatever the service uses; the app\'s own port is set by the host.' };
  if (/(ENABLED|ENABLE|DISABLED|DEBUG|VERBOSE|SSL|TLS|SECURE|MAINTENANCE|MODE_ON)$/.test(name)) return { group: 'Other', type: 'bool', title: 'On/off switch', desc: 'Turns a feature on or off.', how: 'true or false.' };
  if (/(TIMEOUT|LIMIT|MAX|MIN|INTERVAL|DELAY|TTL|COUNT|SIZE|RETRIES|DAYS|HOURS|MINUTES|SECONDS|MS)$/.test(name)) return { group: 'Other', type: 'number', title: 'Number setting', desc: 'A limit or time value.', how: 'A number. Use the value from .env.example if you are unsure.' };
  if (/(NAME|TITLE|LABEL|PREFIX|BRAND|SITE_NAME)$/.test(name)) return { group: 'Other', type: 'text', title: 'Name / label', desc: 'A display name.', how: 'Your choice (for example your brand name).' };
  return { group: 'Other', type: 'text', title: 'Setting', desc: 'A setting the code reads.', how: 'Not recognised automatically. Open the file(s) listed under "used in" to see what value it expects, or check the project\'s README.' };
}

/** Describe one variable. `fromFile` is true if it came from the project's own .env.example etc. */
function describe(name) {
  const hit = RULES.find((r) => r.test.test(name));
  const info = hit ? { ...hit } : generic(name);
  delete info.test;
  info.known = !!hit;
  if (isPublicBuildVar(name) && /(SECRET|PRIVATE|PASSWORD|SERVICE_ROLE|TOKEN)/.test(name)) info.leaks = true;
  return info;
}

function makeValue(format, cryptoMod) {
  const crypto = cryptoMod || require('crypto');
  switch (format) {
    case 'hex32': return crypto.randomBytes(32).toString('hex');
    case 'b64-32': return crypto.randomBytes(32).toString('base64');
    case 'uuid': return crypto.randomUUID();
    case 'password': {
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
      let out = '';
      for (let i = 0; i < 24; i++) out += chars[crypto.randomInt(chars.length)];
      return out;
    }
    default: return '';
  }
}

module.exports = { describe, isSystemVar, isPlatformVar, isPublicBuildVar, makeValue, RULES };
