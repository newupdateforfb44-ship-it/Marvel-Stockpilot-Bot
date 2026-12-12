// services/deployGuide/hosts.js — one guide per hosting provider, built from a scan.
//
// Each host says (1) whether every part of the project fits it, and why, and
// (2) the exact ordered steps + config files to use. All plain templates.
//
// Dashboard wording changes now and then; the guides name the settings
// ("Root Directory", "Build Command"...) rather than describing pixel positions.

const clean = (s) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
const q = (s) => JSON.stringify(clean(s));               // safe YAML/JSON string
const dirArg = (c) => (c.dir ? c.dir : '.');
const where = (c) => (c.dir ? `the "${c.dir}" folder` : 'the project root');
const reqNames = (c) => c.env.filter((e) => e.required).map((e) => e.name);
const isSleepy = { render: true, koyeb: true };

// ------------------------------------------------------------ small generators
function dockerfile(c) {
  const mgr = c.packageManager || 'npm';
  if (c.lang === 'node' && c.shape === 'static') {
    const major = c.runtime ? c.runtime.suggested : '20';
    const i = mgr === 'npm' ? 'npm install' : `corepack enable && ${mgr} install`;
    return `# build the site, then serve the files with nginx
FROM node:${major}-slim AS build
WORKDIR /app
COPY . .
RUN ${i}
RUN ${c.commands.build.replace(/^(npm|yarn|pnpm|bun)\b/, (m) => m)}

FROM nginx:alpine
COPY --from=build /app/${c.commands.outputDir || 'dist'} /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
`;
  }
  if (c.lang === 'static') {
    return `FROM nginx:alpine
COPY . /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
`;
  }
  if (c.lang === 'node') {
    const major = c.runtime ? c.runtime.suggested : '20';
    const needsFull = !!c.commands.build || mgr !== 'npm';
    const install = mgr === 'npm' ? (needsFull ? 'npm install' : 'npm install --omit=dev') : `corepack enable && ${mgr} install`;
    const start = (c.commands.start || 'node server.js').replace(/"/g, '\\"');
    return `FROM node:${major}-slim
WORKDIR /app
COPY package*.json ./
RUN ${install}
COPY . .
${c.commands.build ? `RUN ${c.commands.build}\n` : ''}ENV NODE_ENV=production PORT=${c.defaultPort || 3000}
EXPOSE ${c.defaultPort || 3000}
CMD ["sh", "-c", "${start}"]
`;
  }
  if (c.lang === 'python') {
    const v = c.runtime ? c.runtime.suggested : '3.12';
    const start = (c.commands.start || 'python main.py').replace(/"/g, '\\"');
    const port = c.defaultPort || 8000;
    return `FROM python:${v}-slim
WORKDIR /app
COPY requirements.txt ./
RUN ${c.commands.install || 'pip install -r requirements.txt'}
COPY . .
ENV PYTHONUNBUFFERED=1 PORT=${port}
EXPOSE ${port}
CMD ["sh", "-c", "${start}"]
`;
  }
  if (c.lang === 'php') {
    return `FROM php:${(c.runtime && c.runtime.suggested) || '8.2'}-cli
RUN apt-get update && apt-get install -y --no-install-recommends git unzip && rm -rf /var/lib/apt/lists/*
COPY --from=composer:2 /usr/bin/composer /usr/bin/composer
WORKDIR /app
COPY . .
RUN composer install --no-dev --optimize-autoloader
ENV PORT=8080
EXPOSE 8080
# PHP's built-in server is fine for small sites. For heavy traffic use an Apache/nginx + php-fpm image.
CMD ["sh", "-c", "php -S 0.0.0.0:$PORT -t ${c.docRoot || '.'}"]
`;
  }
  return '';
}

const NGINX_CONF = `server {
  listen 80;
  root /usr/share/nginx/html;
  index index.html;
  location / {
    try_files $uri $uri/ /index.html;
  }
}
`;
const DOCKERIGNORE = `node_modules
.git
.env
.env.*
!.env.example
dist
build
__pycache__
*.pyc
venv
.venv
`;

function procfileLine(c) {
  const start = c.commands.start || '';
  return `${c.shape === 'worker' ? 'worker' : 'web'}: ${clean(start)}`;
}

function renderYaml(scan, mode) {
  const lines = ['# Render Blueprint: New > Blueprint > pick your repo. Secret values are asked for in the dashboard.', 'services:'];
  for (const c of scan.components) {
    const fit = mode(c);
    if (!fit || fit.level === 'no') continue;
    const svcName = clean(`${scan.projectName}-${c.id}`).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || c.id;
    const isStatic = c.shape === 'static';
    if (c.lang === 'php' || c.lang === 'docker') {
      lines.push(`  - type: web`, `    name: ${svcName}`, `    runtime: docker`, `    plan: free`);
      if (c.dir) lines.push(`    rootDir: ${c.dir}`, `    dockerContext: ${c.dir}`, `    dockerfilePath: ${c.dir}/Dockerfile`);
    } else if (isStatic) {
      lines.push(`  - type: web`, `    name: ${svcName}`, `    runtime: static`);
      if (c.dir) lines.push(`    rootDir: ${c.dir}`);
      lines.push(`    buildCommand: ${q([c.commands.install, c.commands.build].filter(Boolean).join(' && '))}`, `    staticPublishPath: ${c.commands.outputDir || 'dist'}`);
      if (c.spa) lines.push(`    routes:`, `      - type: rewrite`, `        source: /*`, `        destination: /index.html`);
    } else {
      lines.push(`  - type: ${c.shape === 'worker' ? 'worker' : 'web'}`, `    name: ${svcName}`, `    runtime: ${c.lang === 'python' ? 'python' : 'node'}`);
      if (c.shape !== 'worker') lines.push(`    plan: free`);
      if (c.dir) lines.push(`    rootDir: ${c.dir}`);
      lines.push(`    buildCommand: ${q([c.commands.install, c.commands.build].filter(Boolean).join(' && '))}`, `    startCommand: ${q(c.commands.start)}`);
      if (c.shape !== 'worker') lines.push(`    healthCheckPath: /`);
    }
    const envs = c.env.filter((e) => !e.onlyInExample || e.required);
    const extra = [];
    if (c.lang === 'node' && c.shape !== 'static' && c.runtime) extra.push(['NODE_VERSION', c.runtime.suggested]);
    if (c.lang === 'python' && c.runtime) extra.push(['PYTHON_VERSION', /^\d+\.\d+\.\d+$/.test(c.runtime.declared) ? c.runtime.declared : '3.12.3']);
    if (envs.length || extra.length) {
      lines.push(`    envVars:`);
      for (const [k, v] of extra) lines.push(`      - key: ${k}`, `        value: ${q(v)}`);
      for (const e of envs) {
        if (e.name === 'NODE_ENV') { lines.push(`      - key: NODE_ENV`, `        value: production`); continue; }
        if (e.generate && e.generate.includes('hex32') && /(SECRET|JWT|SESSION|COOKIE)/.test(e.name) && !/ENCRYPTION/.test(e.name) && !/^WORKER_SECRET$/.test(e.name)) lines.push(`      - key: ${e.name}`, `        generateValue: true`);
        else lines.push(`      - key: ${e.name}`, `        sync: false`);
      }
    }
    lines.push('');
  }
  return lines.join('\n');
}

function gitignoreFor(scan) {
  const py = scan.components.some((c) => c.lang === 'python');
  return `node_modules/\n.env\n.env.*\n!.env.example\ndist/\nbuild/\n*.log\n.DS_Store\n${py ? '__pycache__/\n*.pyc\nvenv/\n.venv/\n' : ''}`;
}

// ------------------------------------------------------------ shared step builders
function gitStep(scan, why) {
  const gi = !scan.existing.gitignore;
  return {
    title: 'Put the project on GitHub',
    body: `${why} Create a free account at github.com, then New repository (Private is fine). Upload the CONTENTS of your project folder (not the ZIP itself).\n\n• Do NOT upload .env files or node_modules/venv.\n• GitHub's web uploader accepts up to 100 files at a time. If you have more, use git on your computer:${gi ? '\n• Your ZIP has no .gitignore: add the one generated below first so secrets and junk are never uploaded.' : ''}`,
    code: `git init\ngit add .\ngit commit -m "first deploy"\ngit branch -M main\ngit remote add origin https://github.com/YOUR-NAME/YOUR-REPO.git\ngit push -u origin main`,
  };
}

function servicesSteps(scan) {
  const seen = new Map();
  for (const c of scan.components) for (const s of c.serviceList || []) if (!seen.has(s.id)) seen.set(s.id, { s, comps: [c.name] }); else seen.get(s.id).comps.push(c.name);
  const out = [];
  for (const { s, comps } of seen.values()) {
    const vars = scan.components.flatMap((c) => c.env.filter((e) => e.group === 'Database').map((e) => e.name));
    out.push({
      title: `Create the ${s.name} database first`,
      body: `${s.setup}\nUsed by: ${comps.join(', ')}. Paste the result into the matching variable${vars.length ? ` (${[...new Set(vars)].slice(0, 4).join(', ')})` : ''} in the Environment step.`,
    });
  }
  return out;
}

function wiringStep(scan, hostName) {
  const urlVars = scan.components.flatMap((c) => c.env.filter((e) => e.type === 'url' && e.group === 'URLs').map((e) => ({ c: c.name, name: e.name })));
  if (!urlVars.length) return null;
  const multi = scan.components.length > 1;
  const names = [...new Set(urlVars.map((u) => u.name))].slice(0, 8).join(', ');
  return {
    title: 'Fill in the address variables after the first deploy',
    body: `${multi ? 'Your parts point at each other, so the order is: deploy the backend first, copy its address, put it in the frontend variable, deploy the frontend, then copy the frontend address back into the backend variable (CORS / FRONTEND_ORIGIN style) and redeploy the backend.' : `Variables like ${names} hold your site's own public address, which ${hostName} only gives you after the first deploy.`}\nVariables to set this way: ${names}. Use https:// and no trailing slash. Frontend (VITE_ / REACT_APP_) variables are baked in during the build, so redeploy the frontend after changing them.`,
  };
}

function envStep(c, how, extraBody = '') {
  const req = reqNames(c);
  const build = c.env.filter((e) => e.buildTime).map((e) => e.name);
  return {
    title: `Add the environment variables for ${c.name}`,
    body: `${how}${req.length ? `\nRequired: ${req.join(', ')}.` : '\nThis part needs no required variables.'}${build.length ? `\nBuild-time (must exist BEFORE the build runs): ${build.join(', ')}.` : ''}${extraBody ? `\n${extraBody}` : ''}\nFill them in the "Environment variables" box on this page and press "Copy .env".`,
  };
}

function finishSteps(scan, host, extra = []) {
  const bots = scan.components.filter((c) => c.bot);
  const steps = [...extra];
  const wire = wiringStep(scan, host);
  if (wire) steps.push(wire);
  const hook = scan.components.find((c) => c.telegramWebhook);
  if (hook) steps.push({ title: 'Telegram webhook', body: `This project registers a Telegram webhook. It needs your final public HTTPS address (the BASE / PUBLIC URL variable) set BEFORE it can work. After setting it, redeploy once and check the logs for the webhook being registered.` });
  if (bots.some((b) => b.telegramPolling || b.shape === 'worker')) steps.push({ title: 'Run the bot in only ONE place', body: 'A Telegram bot token can only be polled by one running copy. Stop the bot on your computer (and on any old host) before starting it here, or you get "409 Conflict" errors.' });
  steps.push({ title: 'Check that it works', body: `Open the live address in a browser, then read the service logs for errors. "Missing environment variable" or "Cannot find module" in the logs means a variable is not set or a package is missing from package.json / requirements.txt.` });
  return steps;
}

const cautionList = (c, hostId) => {
  const out = [];
  if (c.persistence && c.persistence.length) {
    const fix = {
      render: 'Render free has no persistent disk (a paid disk can be attached). Use a hosted database instead.',
      railway: 'Attach a Railway Volume to keep this data across deploys, or use a hosted database.',
      fly: 'Create a Fly volume (fly volumes create) and mount it, or use a hosted database.',
      heroku: 'Heroku dynos lose local files every restart and cannot keep them. Use a hosted database.',
      koyeb: 'Koyeb instances lose local files on redeploy. Use a hosted database or a volume.',
      docker: 'Mount a Docker volume (-v) for that data so it survives container restarts.',
      vps: null, cpanel: null,
    }[hostId];
    if (fix) out.push({ level: 'warn', text: `${c.name}: stores data on local disk (${c.persistence.join(', ')}). ${fix}` });
  }
  if (hostId === 'render' && (c.integrations || []).includes('Email (SMTP)')) out.push({ level: 'warn', text: `${c.name}: sends email over SMTP. Render's free web services have blocked outgoing SMTP ports, so mail may silently fail. Use an HTTP email API (Resend, SendGrid, Brevo) or a paid instance.` });
  if (c.headlessBrowser && c.headlessBrowser.length && !['vps', 'docker'].includes(hostId)) out.push({ level: 'warn', text: `${c.name}: uses a headless browser (${c.headlessBrowser.join(', ')}); it needs a lot of RAM and Chromium installed, which free plans rarely allow.` });
  if (c.alwaysOn && isSleepy[hostId]) out.push({ level: 'warn', text: `${c.name}: must stay awake (bot / scheduled jobs), but free ${hostId === 'render' ? 'Render' : 'Koyeb'} web services sleep after ~15 min without visits. Point a free uptime pinger (UptimeRobot, cron-job.org) at its /health URL every 5-10 minutes, or use a paid always-on plan.` });
  return out;
};

// ------------------------------------------------------------ host definitions
const G = 'great'; const OK = 'ok'; const NO = 'no';
const NEEDS_ALWAYS = (c) => c.shape === 'worker';
const noHttpWorker = (c) => c.shape === 'worker' && !c.hasHttp;

const HOSTS = [
  // ---------------------------------------------------------------- Render
  {
    id: 'render', name: 'Render', aliases: ['render', 'render.com', 'onrender'], tagline: 'Easy GitHub-connected hosting for sites, APIs and bots.',
    free: 'Free web services and static sites exist; free web services sleep after ~15 min of no traffic. Background workers and persistent disks are paid.',
    envFormat: 'dotenv',
    envHow: 'Open the service > Environment > "Add from .env" and paste the block (or add them one by one), then Save. Saving redeploys.',
    fit(c) {
      if (c.shape === 'static') return { level: G, mode: 'Static Site', why: 'Static sites are free and fast on Render.' };
      if (c.lang === 'php') return { level: OK, mode: 'Web Service (Docker)', why: 'Render has no native PHP runtime, so it runs from a Dockerfile (generated below).' };
      if (c.lang === 'docker') return { level: G, mode: 'Web Service (Docker)', why: 'Render builds your Dockerfile.' };
      if (noHttpWorker(c)) return { level: OK, mode: 'Web Service + keep-alive', why: 'Background Workers are paid on Render. On the free plan the bot must open a small web port (a /health route) and be pinged, otherwise Render stops it.' };
      if (c.shape === 'worker') return { level: G, mode: 'Background Worker', why: 'Fits a Background Worker (paid) or a free Web Service with a port.' };
      return { level: G, mode: 'Web Service', why: 'Runs as a Web Service.' };
    },
    build(scan, fit) {
      const steps = [gitStep(scan, 'Render deploys from a Git repository.'), ...servicesSteps(scan)];
      steps.push({ title: 'Create an account and connect GitHub', body: 'Go to render.com > Get Started, sign in with GitHub and allow access to the repository.' });
      steps.push({ title: 'Easiest way: use the generated render.yaml (Blueprint)', body: `Add the generated render.yaml to the ROOT of your repo and push. In Render: New > Blueprint > pick the repo. It creates every part below with the right commands and asks you for each secret value.${scan.existing.renderYaml ? '\nYour project already has a render.yaml: replace it with the generated one (or compare them).' : ''}\nPrefer clicking? Skip this and follow the per-part steps instead.` });
      for (const c of scan.components) {
        const f = fit(c); if (!f || f.level === NO) continue;
        const s = [];
        s.push(`New > ${f.mode.startsWith('Static') ? 'Static Site' : f.mode.startsWith('Background') ? 'Background Worker' : 'Web Service'} > pick the repo.`);
        if (c.dir) s.push(`Root Directory: ${c.dir}`);
        if (f.mode.includes('Docker')) s.push('Language/Runtime: Docker (Dockerfile path from the generated file).');
        else if (c.shape === 'static') s.push(`Build Command: ${[c.commands.install, c.commands.build].filter(Boolean).join(' && ')}`, `Publish Directory: ${c.commands.outputDir || 'dist'}`);
        else s.push(`Runtime: ${c.lang === 'python' ? 'Python 3' : 'Node'}`, `Build Command: ${[c.commands.install, c.commands.build].filter(Boolean).join(' && ')}`, `Start Command: ${c.commands.start}`);
        if (/Web Service/.test(f.mode)) s.push('Instance type: Free (or a paid one if it must never sleep).');
        steps.push({ title: `Create the ${c.name} service (${f.mode})`, body: s.join('\n') });
        if (c.shape === 'static' && c.spa) steps.push({ title: `Make page refreshes work for ${c.name}`, body: 'Static Site > Redirects/Rewrites > add a rule: Source /*  Destination /index.html  Action: Rewrite. Without it, refreshing or opening a deep link shows "Not Found". (Already in render.yaml.)' });
        if (c.runtime && c.lang === 'node' && c.shape !== 'static') steps.push({ title: `Pick the Node version for ${c.name}`, body: `Add an environment variable NODE_VERSION = ${c.runtime.suggested}${c.runtime.declared ? ` (package.json says "${c.runtime.declared}")` : ''}.` });
        if (c.runtime && c.lang === 'python') steps.push({ title: `Pick the Python version for ${c.name}`, body: 'Add an environment variable PYTHON_VERSION (full version, for example 3.12.3) or a .python-version file.' });
        if (noHttpWorker(c)) steps.push({ title: `Keep ${c.name} awake on the free plan`, body: 'Add a tiny web server to the bot that answers /health with "ok" on process.env.PORT (Node: http.createServer; Python: a Flask/aiohttp route in a thread), then point UptimeRobot at https://YOUR-SERVICE.onrender.com/health every 5 minutes.' });
        steps.push(envStep(c, this.envHow));
      }
      return {
        steps: finishSteps(scan, 'Render', [{ title: 'Deploy', body: 'Press Create / Deploy. The first build takes a few minutes; watch the Logs tab. Render gives you an address like https://name.onrender.com.' }]),
        pre: steps,
        files: [
          { name: 'render.yaml', where: 'repo root', content: renderYaml(scan, fit), note: 'Blueprint for every part. Secrets marked sync:false are asked in the dashboard.' },
          ...(!scan.existing.gitignore ? [{ name: '.gitignore', where: 'repo root', content: gitignoreFor(scan) }] : []),
          ...dockerFiles(scan, (c) => c.lang === 'php', 'when Render builds PHP from Docker'),
        ],
      };
    },
  },

  // ---------------------------------------------------------------- Railway
  {
    id: 'railway', name: 'Railway', aliases: ['railway', 'railway.app'], tagline: 'Fast deploys for servers, workers and databases.',
    free: 'No permanent free plan: a one-time trial credit, then a small paid plan (check railway.com/pricing). Services stay awake.',
    envFormat: 'dotenv',
    envHow: 'Open the service > Variables > "Raw Editor", paste the block, then Update Variables.',
    fit(c) {
      if (c.shape === 'static') return { level: OK, mode: 'Static site service', why: 'Works (served with a small static server), though Cloudflare/Netlify/Vercel are simpler and free for static sites.' };
      if (c.lang === 'php') return { level: OK, mode: 'Service (auto-detected PHP)', why: 'Railway detects PHP/Composer projects automatically.' };
      if (c.shape === 'worker') return { level: G, mode: 'Service (worker)', why: 'Always-on, no port needed: a good fit for bots.' };
      return { level: G, mode: 'Service', why: 'Detects your project automatically and keeps it awake.' };
    },
    build(scan, fit) {
      const steps = [gitStep(scan, 'Railway deploys from GitHub (or from your computer with its CLI).'), ...servicesSteps(scan)];
      steps.push({ title: 'Create the project', body: 'railway.com > sign in with GitHub > New Project > Deploy from GitHub repo > pick the repo. For a database use New > Database and copy its connection variables.' });
      for (const c of scan.components) {
        const f = fit(c); if (!f || f.level === NO) continue;
        const s = [scan.components.length > 1 ? 'In the same project: New > GitHub Repo (the same repo) to add this as its own service.' : 'Open the service created from your repo.'];
        s.push('Settings tab:');
        if (c.dir) s.push(`• Root Directory: /${c.dir}`);
        if (c.shape === 'static') s.push(`• Build Command: ${[c.commands.install, c.commands.build].filter(Boolean).join(' && ')}`, `• Start Command: npx serve -s ${c.commands.outputDir || 'dist'} -l $PORT`);
        else { s.push(`• Build Command: ${[c.commands.install, c.commands.build].filter(Boolean).join(' && ') || '(auto)'}`, `• Start Command: ${c.commands.start || '(auto)'}`); }
        if (c.shape !== 'worker') s.push('• Networking > Generate Domain to get a public https address.');
        steps.push({ title: `Set up the ${c.name} service`, body: s.join('\n') });
        steps.push(envStep(c, this.envHow));
        if (c.runtime && c.lang === 'node') steps.push({ title: `Node version for ${c.name}`, body: `Railway reads "engines" from package.json. ${c.runtime.declared ? `You have "${c.runtime.declared}".` : `Add  "engines": { "node": "${c.runtime.suggested}.x" }  to package.json.`}` });
      }
      return { steps: finishSteps(scan, 'Railway', [{ title: 'Deploy', body: 'Railway builds automatically on every push. Watch Deployments > View logs.' }]), pre: steps, files: [...(!scan.existing.gitignore ? [{ name: '.gitignore', where: 'repo root', content: gitignoreFor(scan) }] : [])] };
    },
  },

  // ---------------------------------------------------------------- Vercel
  {
    id: 'vercel', name: 'Vercel', aliases: ['vercel', 'vercel.com'], tagline: 'Best for front-end sites and Next.js.',
    free: 'Free Hobby plan for personal projects (usage limits apply).',
    envFormat: 'dotenv',
    envHow: 'Project > Settings > Environment Variables. Click into the Key field and paste the whole .env block (Vercel splits it into rows), choose Production (and Preview), Save. Redeploy afterwards.',
    fit(c) {
      if (c.shape === 'static') return { level: G, mode: 'Static / framework project', why: 'Exactly what Vercel is built for.' };
      if (c.isSsr && ['next', 'nuxt', 'sveltekit', 'remix', 'astro'].includes(c.framework)) return { level: G, mode: 'Framework project', why: `${c.frameworkLabel} is supported natively.` };
      if (c.shape === 'worker') return { level: NO, mode: '', why: 'Vercel runs short-lived serverless functions. A bot or script that must stay running (polling, timers) cannot run there.' };
      if (c.lang === 'php' || c.lang === 'docker') return { level: NO, mode: '', why: `Vercel does not run ${c.lang === 'php' ? 'PHP' : 'Docker containers'}.` };
      if (c.websockets) return { level: NO, mode: '', why: 'WebSockets / Socket.IO need a long-running server, which Vercel does not provide.' };
      return { level: NO, mode: '', why: `${c.frameworkLabel} here is a long-running server (app.listen). Vercel only runs serverless functions, so it would have to be rewritten to export a handler under /api. Use Render, Railway or a VPS for this part instead.` };
    },
    build(scan, fit) {
      const steps = [gitStep(scan, 'Vercel deploys from a Git repository (the CLI can also deploy from a folder).')];
      steps.push({ title: 'Create an account', body: 'vercel.com > Sign up with GitHub > Add New > Project > Import your repository.' });
      for (const c of scan.components) {
        const f = fit(c); if (!f || f.level === NO) continue;
        const s = [];
        if (c.dir) s.push(`Root Directory: ${c.dir}  (click Edit next to it)`);
        s.push(`Framework Preset: ${c.frameworkLabel || 'Other'} (usually auto-detected)`);
        if (c.shape === 'static') s.push(`Build Command: ${c.commands.build}`, `Output Directory: ${c.commands.outputDir}`, `Install Command: ${c.commands.install}`);
        steps.push({ title: `Import ${c.name}`, body: s.join('\n') });
        steps.push(envStep(c, this.envHow, 'Do this on the import screen (Environment Variables section) BEFORE pressing Deploy so the first build has them.'));
        if (c.shape === 'static' && c.spa) steps.push({ title: `Fix page refresh (SPA routing) for ${c.name}`, body: 'Add the generated vercel.json next to package.json (inside the project folder) so deep links like /dashboard do not 404.' });
      }
      return {
        steps: finishSteps(scan, 'Vercel', [{ title: 'Deploy', body: 'Press Deploy. Vercel gives you https://name.vercel.app. Every push to GitHub redeploys.' }]),
        pre: steps,
        files: scan.components.filter((c) => fit(c).level !== NO && c.shape === 'static' && c.spa).map((c) => ({ name: 'vercel.json', where: c.dir || 'repo root', content: '{\n  "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]\n}\n' })),
      };
    },
  },

  // ---------------------------------------------------------------- Netlify
  {
    id: 'netlify', name: 'Netlify', aliases: ['netlify', 'netlify.com'], tagline: 'Great for static sites; also takes a drag-and-drop of a build folder.',
    free: 'Free plan with usage limits.',
    envFormat: 'dotenv',
    envHow: 'Site configuration > Environment variables > Add a variable > "Import from a .env file" and paste/upload. Then trigger a new deploy.',
    fit(c) {
      if (c.shape === 'static') return { level: G, mode: 'Site', why: 'Built for this. You can even drag-and-drop the built folder with no GitHub.' };
      if (c.isSsr && ['next', 'nuxt', 'astro', 'sveltekit', 'remix'].includes(c.framework)) return { level: OK, mode: 'Framework site', why: `${c.frameworkLabel} works through Netlify's framework adapter; test it before relying on it.` };
      if (c.shape === 'worker') return { level: NO, mode: '', why: 'Netlify cannot keep a bot or script running; it only runs short serverless functions.' };
      return { level: NO, mode: '', why: 'This is a long-running server. Netlify runs static files and short functions only, so a backend like this needs Render, Railway, Fly or a VPS.' };
    },
    build(scan, fit) {
      const steps = [];
      const comps = scan.components.filter((c) => fit(c).level !== NO);
      steps.push(gitStep(scan, 'Netlify deploys from a Git repository (or drag-and-drop, see the tip below).'));
      steps.push({ title: 'Create an account', body: 'netlify.com > Sign up > Add new site > Import an existing project > GitHub > pick the repo.' });
      for (const c of comps) {
        const s = [];
        if (c.dir) s.push(`Base directory: ${c.dir}`);
        s.push(`Build command: ${c.commands.build}`, `Publish directory: ${c.commands.outputDir}`);
        steps.push({ title: `Configure ${c.name}`, body: s.join('\n') + '\nIf you add the generated netlify.toml these are filled in for you.' });
        steps.push(envStep(c, this.envHow));
      }
      steps.push({ title: 'Tip: no GitHub? Drag and drop', body: 'Run the build on your computer (npm install && npm run build), then in Netlify > Sites drag the output folder (dist/build) onto the deploy box. Environment variables must be set before you build locally.' });
      return {
        steps: finishSteps(scan, 'Netlify', [{ title: 'Deploy', body: 'Press Deploy site. You get https://name.netlify.app.' }]),
        pre: steps,
        files: comps.filter((c) => c.shape === 'static').map((c) => ({
          name: 'netlify.toml', where: 'repo root',
          content: `[build]\n${c.dir ? `  base = ${q(c.dir)}\n` : ''}  command = ${q(c.commands.build)}\n  publish = ${q(c.commands.outputDir)}\n${c.runtime ? `\n[build.environment]\n  NODE_VERSION = ${q(c.runtime.suggested)}\n` : ''}${c.spa ? '\n[[redirects]]\n  from = "/*"\n  to = "/index.html"\n  status = 200\n' : ''}`,
        })),
      };
    },
  },

  // ---------------------------------------------------------------- Fly.io
  {
    id: 'fly', name: 'Fly.io', aliases: ['fly', 'fly.io', 'flyio'], tagline: 'Runs Docker containers close to users; good for bots and APIs.',
    free: 'Small free allowance may apply but a card is usually required. Check fly.io/docs/about/pricing.',
    envFormat: 'fly',
    envHow: 'Run  fly secrets import < .env  from the folder containing your .env (or  fly secrets set NAME=value). Secrets are stored encrypted and trigger a deploy.',
    fit(c) {
      if (c.shape === 'static') return { level: OK, mode: 'App (nginx container)', why: 'Works through an nginx container (generated), though Cloudflare/Netlify are simpler for static sites.' };
      return { level: G, mode: 'App', why: 'Runs your app in a container (a Dockerfile is generated if you have none).' };
    },
    build(scan, fit) {
      const steps = [];
      steps.push({ title: 'Install the Fly CLI and sign up', body: 'Install flyctl (fly.io/docs/flyctl/install), then:', code: 'fly auth signup\n# or: fly auth login' });
      steps.push(...servicesSteps(scan));
      for (const c of scan.components) {
        const f = fit(c); if (!f || f.level === NO) continue;
        const port = c.shape === 'static' ? 80 : (c.defaultPort || 8080);
        steps.push({ title: `Deploy ${c.name}`, body: `${c.dir ? `From inside the "${c.dir}" folder` : 'From the project folder'}: add the generated Dockerfile${c.dir || ''}${scan.existing.dockerfile ? ' (you may already have one: keep yours)' : ''} and fly.toml, then:`, code: `${c.dir ? `cd ${c.dir}\n` : ''}fly launch --no-deploy --copy-config --name YOUR-APP-NAME\n# add your secrets (see next step), then:\nfly deploy` });
        steps.push(envStep(c, this.envHow));
        if (c.shape !== 'worker') steps.push({ title: `Check ${c.name}'s port`, body: `fly.toml uses internal_port = ${port}; your app must listen on that port (it reads PORT, which fly.toml sets).` });
        if (c.persistence && c.persistence.length) steps.push({ title: `Keep ${c.name}'s data`, body: 'Create a volume and mount it where the app writes:', code: 'fly volumes create data --size 1\n# fly.toml\n[mounts]\n  source = "data"\n  destination = "/app/data"' });
      }
      return {
        steps: finishSteps(scan, 'Fly.io', [{ title: 'Open it', body: 'fly open  (or https://YOUR-APP-NAME.fly.dev). View logs with  fly logs.' }]),
        pre: steps,
        files: [
          ...scan.components.filter((c) => fit(c).level !== NO).flatMap((c) => {
            const port = c.shape === 'static' ? 80 : (c.defaultPort || 8080);
            const toml = `app = "YOUR-APP-NAME"\nprimary_region = "iad"\n\n[build]\n\n[env]\n  PORT = "${port}"\n${c.shape === 'worker' ? '' : `\n[http_service]\n  internal_port = ${port}\n  force_https = true\n  auto_stop_machines = "off"\n  auto_start_machines = true\n  min_machines_running = 1\n`}`;
            return [{ name: 'fly.toml', where: c.dir || 'project root', content: toml }, ...dockerFiles({ components: [c], existing: scan.existing }, () => true, 'for Fly (needed because Fly builds containers)')];
          }),
        ],
      };
    },
  },

  // ---------------------------------------------------------------- Heroku
  {
    id: 'heroku', name: 'Heroku', aliases: ['heroku'], tagline: 'Classic push-to-deploy platform (paid).',
    free: 'No free plan; the cheapest dynos are a few dollars a month.',
    envFormat: 'heroku',
    envHow: 'Dashboard > your app > Settings > Reveal Config Vars, or use the one-line  heroku config:set ...  command from the box above.',
    fit(c) {
      if (c.shape === 'static') return { level: OK, mode: 'App (static buildpack)', why: 'Possible but not what Heroku is good at; Netlify/Cloudflare are free for static sites.' };
      if (c.lang === 'docker') return { level: OK, mode: 'Container', why: 'Heroku can run containers (heroku stack:set container).' };
      if (c.shape === 'worker') return { level: G, mode: 'Worker dyno', why: 'Uses a "worker" process type in the Procfile.' };
      return { level: G, mode: 'Web dyno', why: 'Standard fit (Procfile "web" process).' };
    },
    build(scan, fit) {
      const steps = [];
      steps.push({ title: 'Create an account and install the CLI', body: 'heroku.com > sign up, add a payment method (required for any dyno), install the Heroku CLI, then log in.', code: 'heroku login' });
      steps.push(...servicesSteps(scan));
      for (const c of scan.components) {
        const f = fit(c); if (!f || f.level === NO) continue;
        steps.push({ title: `Create the ${c.name} app`, body: `${c.dir ? `Heroku deploys a whole repo, so for a sub-folder use  git subtree push --prefix ${c.dir} heroku main  instead of git push.\n` : ''}Add the generated Procfile${c.dir ? ` inside "${c.dir}"` : ''}, commit, then:`, code: `heroku create YOUR-APP-NAME\n${c.dir ? `git subtree push --prefix ${c.dir} heroku main` : 'git push heroku main'}${c.shape === 'worker' ? '\nheroku ps:scale web=0 worker=1' : ''}` });
        steps.push(envStep(c, this.envHow));
        if (c.runtime && c.lang === 'node') steps.push({ title: `Node version for ${c.name}`, body: `Heroku reads  "engines": { "node": "${c.runtime.suggested}.x" }  in package.json.` });
        if (c.runtime && c.lang === 'python') steps.push({ title: `Python version for ${c.name}`, body: `Add a .python-version file containing  ${c.runtime.suggested}  (or runtime.txt with python-${c.runtime.suggested}.x).` });
      }
      return {
        steps: finishSteps(scan, 'Heroku', [{ title: 'Open it', body: 'heroku open  and  heroku logs --tail  to watch for errors.' }]),
        pre: steps,
        files: scan.components.filter((c) => fit(c).level !== NO && c.commands.start && c.shape !== 'static').map((c) => ({ name: 'Procfile', where: c.dir || 'repo root', content: procfileLine(c) + '\n' })),
      };
    },
  },

  // ---------------------------------------------------------------- Koyeb
  {
    id: 'koyeb', name: 'Koyeb', aliases: ['koyeb'], tagline: 'Simple GitHub/Docker deploys with a small free instance.',
    free: 'A free web instance is offered (it scales to zero when idle). Check koyeb.com/pricing.',
    envFormat: 'dotenv',
    envHow: 'Service > Settings > Environment variables > Bulk edit, paste the block, Save and redeploy.',
    fit(c) {
      if (c.shape === 'static') return { level: OK, mode: 'Web Service', why: 'Possible via buildpack/Docker, but Cloudflare/Netlify are simpler for static sites.' };
      if (c.shape === 'worker') return { level: OK, mode: 'Worker', why: 'Workers exist but are not part of the free instance; free works best with an HTTP port.' };
      return { level: G, mode: 'Web Service', why: 'Builds from GitHub or a Dockerfile and runs as a web service.' };
    },
    build(scan, fit) {
      const steps = [gitStep(scan, 'Koyeb deploys from GitHub or a Docker image.'), ...servicesSteps(scan)];
      steps.push({ title: 'Create an account', body: 'koyeb.com > sign up > Create Service > GitHub > pick the repo.' });
      for (const c of scan.components) {
        const f = fit(c); if (!f || f.level === NO) continue;
        const s = [`Builder: ${c.lang === 'docker' || c.lang === 'php' ? 'Dockerfile' : 'Buildpack'}`];
        if (c.dir) s.push(`Work directory: ${c.dir}`);
        if (c.lang !== 'docker' && c.lang !== 'php') s.push(`Build command: ${[c.commands.install, c.commands.build].filter(Boolean).join(' && ')}`, `Run command: ${c.commands.start}`);
        s.push(`Exposed port: ${c.defaultPort || 8000} (must match the port your app listens on; Koyeb passes it as PORT)`);
        s.push('Instance: Free (or a paid one for always-on).');
        steps.push({ title: `Create the ${c.name} service`, body: s.join('\n') });
        steps.push(envStep(c, this.envHow));
      }
      return { steps: finishSteps(scan, 'Koyeb', [{ title: 'Deploy', body: 'Press Deploy and watch the build logs. You get https://name-org.koyeb.app.' }]), pre: steps, files: dockerFiles(scan, (c) => c.lang === 'php', 'when Koyeb builds PHP from Docker') };
    },
  },

  // ---------------------------------------------------------------- Cloudflare Pages
  {
    id: 'cloudflare', name: 'Cloudflare Pages', aliases: ['cloudflare', 'cloudflare pages', 'pages.dev', 'cf pages'], tagline: 'Free, fast static hosting with unlimited bandwidth.',
    free: 'Free plan for static sites.',
    envFormat: 'dotenv',
    envHow: 'Pages project > Settings > Variables and Secrets > Add (Production). Add the same names under Preview if you use previews. Build-time variables must exist before the build.',
    fit(c) {
      if (c.shape === 'static') return { level: G, mode: 'Pages project', why: 'Free static hosting; unknown URLs fall back to index.html automatically when there is no 404.html.' };
      return { level: NO, mode: '', why: c.shape === 'worker' ? 'Pages cannot run a bot or long-running script.' : 'Pages serves static files; a Node/Python/PHP server needs Render, Railway, Fly or a VPS.' };
    },
    build(scan, fit) {
      const steps = [];
      const comps = scan.components.filter((c) => fit(c).level !== NO);
      steps.push({ title: 'Create an account', body: 'dash.cloudflare.com > sign up (free) > Workers & Pages > Create > Pages.' });
      steps.push({ title: 'Pick how to upload', body: 'Connect to Git (needs the project on GitHub, see below) for automatic redeploys, or "Upload assets" to drag in the built folder / a ZIP of it with no GitHub at all.' });
      steps.push(gitStep(scan, 'Only needed if you choose Connect to Git.'));
      for (const c of comps) {
        const s = [];
        if (c.dir) s.push(`Root directory: ${c.dir}`);
        s.push(`Build command: ${[c.commands.install, c.commands.build].filter(Boolean).join(' && ')}`, `Build output directory: ${c.commands.outputDir}`);
        if (c.runtime) s.push(`Add environment variable NODE_VERSION = ${c.runtime.suggested}`);
        steps.push({ title: `Configure ${c.name}`, body: s.join('\n') });
        steps.push(envStep(c, this.envHow));
      }
      return { steps: finishSteps(scan, 'Cloudflare Pages', [{ title: 'Deploy', body: 'Save and Deploy. You get https://name.pages.dev; add your own domain under Custom domains.' }]), pre: steps, files: [] };
    },
  },

  // ---------------------------------------------------------------- GitHub Pages
  {
    id: 'github-pages', name: 'GitHub Pages', aliases: ['github pages', 'github.io', 'gh pages', 'ghpages', 'github'], tagline: 'Free static hosting straight from a repo.',
    free: 'Free for public repos (private repos need a paid GitHub plan).',
    envFormat: 'none',
    envHow: 'GitHub Pages has no server and no runtime environment variables. Only build-time values (VITE_ etc.) can be set: repo > Settings > Secrets and variables > Actions > Variables, then the workflow below passes them to the build. Remember they end up public in the site code.',
    fit(c) {
      if (c.shape === 'static') return { level: G, mode: 'Pages site', why: 'Static files only, which is what this is.' };
      return { level: NO, mode: '', why: 'GitHub Pages only serves static files. It cannot run Node, Python, PHP or a bot.' };
    },
    build(scan, fit) {
      const steps = [gitStep(scan, 'GitHub Pages publishes from a repository.')];
      const comps = scan.components.filter((c) => fit(c).level !== NO);
      for (const c of comps) {
        steps.push({ title: `Prepare ${c.name} for a sub-path`, body: `Project sites live at https://YOU.github.io/REPO-NAME/ , not at the root. ${c.framework === 'vite' ? 'In vite.config set  base: "/REPO-NAME/"  (not needed if you use a custom domain or a repo called YOU.github.io).' : 'Check your framework\'s "base"/"publicPath" setting.'}${c.spa ? ' Client-side routes need a fix: use HashRouter, or copy index.html to 404.html after the build.' : ''}${c.baseConfigured ? `\nYour config already sets base = ${c.baseConfigured}.` : ''}` });
      }
      steps.push({ title: 'Turn on Pages with GitHub Actions', body: 'Add the generated workflow file to the repo, push, then in the repo: Settings > Pages > Source: GitHub Actions. Each push builds and publishes.' });
      steps.push(envStep({ name: 'the build', env: comps.flatMap((c) => c.env) }, this.envHow));
      return {
        steps: finishSteps(scan, 'GitHub Pages'),
        pre: steps,
        files: comps.slice(0, 1).map((c) => ({
          name: '.github/workflows/deploy.yml', where: 'repo root',
          content: `name: Deploy to GitHub Pages
on:
  push:
    branches: [main]
permissions:
  contents: read
  pages: write
  id-token: write
concurrency:
  group: pages
  cancel-in-progress: true
jobs:
  deploy:
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: \${{ steps.deployment.outputs.page_url }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: ${q((c.runtime && c.runtime.suggested) || '20')}
      - run: ${c.dir ? `cd ${c.dir} && ` : ''}${c.commands.install}
      - run: ${c.dir ? `cd ${c.dir} && ` : ''}${c.commands.build}
${c.env.some((e) => e.buildTime) ? `        env:\n${c.env.filter((e) => e.buildTime).map((e) => `          ${e.name}: \${{ vars.${e.name} }}`).join('\n')}\n` : ''}      - uses: actions/configure-pages@v5
      - uses: actions/upload-pages-artifact@v3
        with:
          path: ${q(c.commands.outputDir)}
      - id: deployment
        uses: actions/deploy-pages@v4
`,
        })),
      };
    },
  },

  // ---------------------------------------------------------------- VPS
  {
    id: 'vps', name: 'VPS (Ubuntu server)', aliases: ['vps', 'ubuntu', 'digitalocean', 'digital ocean', 'linode', 'vultr', 'hetzner', 'contabo', 'aws', 'ec2', 'oracle', 'server', 'own server', 'droplet'], tagline: 'Your own Linux server: everything works, you manage it.',
    free: 'Paid (a few dollars a month); some providers have trial credit or free tiers.',
    envFormat: 'dotenv',
    envHow: 'Create a file named .env inside the app folder on the server (nano .env), paste the block, save, then  chmod 600 .env.',
    fit(c) { return { level: G, mode: 'Your server', why: c.shape === 'worker' ? 'Perfect for always-on bots.' : 'Anything runs on a VPS.' }; },
    build(scan, fit) {
      const steps = [];
      steps.push({ title: 'Get a server and log in', body: 'Create an Ubuntu 22.04/24.04 VPS at any provider and note its IP. Log in, update, and open only the needed ports:', code: 'ssh root@YOUR_SERVER_IP\napt update && apt upgrade -y\nufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw --force enable' });
      steps.push({ title: 'Upload your project (no GitHub needed)', body: 'From your computer, send the ZIP and unpack it (adjust the file name):', code: 'scp my-project.zip root@YOUR_SERVER_IP:/var/www/\nssh root@YOUR_SERVER_IP\napt install -y unzip\ncd /var/www && unzip my-project.zip -d myapp' });
      steps.push(...servicesSteps(scan));
      const needsNode = scan.components.some((c) => c.lang === 'node');
      const needsPy = scan.components.some((c) => c.lang === 'python');
      const needsPhp = scan.components.some((c) => c.lang === 'php');
      const needsWeb = scan.components.some((c) => c.shape !== 'worker');
      const inst = [];
      if (needsNode) { const v = (scan.components.find((c) => c.lang === 'node').runtime || {}).suggested || '20'; inst.push(`# Node.js ${v}\ncurl -fsSL https://deb.nodesource.com/setup_${v}.x | bash -\napt install -y nodejs\nnpm install -g pm2`); }
      if (needsPy) inst.push('# Python\napt install -y python3 python3-venv python3-pip');
      if (needsPhp) inst.push('# PHP + Composer\napt install -y php-cli php-fpm php-mbstring php-xml php-curl php-mysql unzip composer');
      if (needsWeb) inst.push('# Web server + free HTTPS\napt install -y nginx certbot python3-certbot-nginx');
      if (inst.length) steps.push({ title: 'Install what the project needs', body: 'Only the parts your project uses:', code: inst.join('\n\n') });
      let port = 3001;
      for (const c of scan.components) {
        const folder = `/var/www/myapp${c.dir ? '/' + c.dir : ''}`;
        const name = c.id;
        if (c.shape === 'static') {
          steps.push({ title: `Build and serve ${c.name}`, body: `Build on the server (or on your computer and upload the output) and let nginx serve it.`, code: `cd ${folder}\n${[c.commands.install, c.commands.build].filter(Boolean).join('\n')}\n# files end up in ${folder}/${c.commands.outputDir || '.'}` });
          steps.push({ title: `Point nginx at ${c.name}`, body: 'Create /etc/nginx/sites-available/' + name + ' with the generated nginx file, then enable it:', code: `ln -s /etc/nginx/sites-available/${name} /etc/nginx/sites-enabled/\nnginx -t && systemctl reload nginx\ncertbot --nginx -d YOUR-DOMAIN.COM` });
        } else if (c.lang === 'php') {
          steps.push({ title: `Set up ${c.name} (PHP)`, body: 'Install dependencies, fix permissions, and point nginx (php-fpm) at the web root. For Laravel the web root is the "public" folder.', code: `cd ${folder}\ncomposer install --no-dev --optimize-autoloader\nchown -R www-data:www-data ${folder}${c.laravel ? '\nphp artisan key:generate --show   # copy into APP_KEY\nphp artisan migrate --force' : ''}` });
        } else {
          const p = port++;
          steps.push({ title: `Install and run ${c.name}`, body: c.lang === 'python' ? 'Create a virtual environment, install packages, and run it with a systemd service (restarts on crash and on reboot) using the generated unit file.' : 'Install packages and run with pm2 (restarts on crash) using the generated ecosystem file.', code: c.lang === 'python' ? `cd ${folder}\npython3 -m venv .venv\n.venv/bin/${c.commands.install.replace(/^pip /, 'pip ')}\nnano .env   # paste the variables\nsystemctl daemon-reload && systemctl enable --now ${name}` : `cd ${folder}\n${c.commands.install}${c.commands.build ? '\n' + c.commands.build : ''}\nnano .env   # paste the variables\npm2 start ecosystem.config.js\npm2 save && pm2 startup` });
          if (c.shape !== 'worker') steps.push({ title: `Expose ${c.name} through nginx + HTTPS`, body: `Use the generated nginx file (it forwards your domain to port ${p}), then:`, code: `ln -s /etc/nginx/sites-available/${name} /etc/nginx/sites-enabled/\nnginx -t && systemctl reload nginx\ncertbot --nginx -d YOUR-DOMAIN.COM` });
        }
        steps.push(envStep(c, this.envHow));
      }
      steps.push({ title: 'Point your domain at the server', body: 'At your domain registrar add an A record: YOUR-DOMAIN.COM -> YOUR_SERVER_IP (wait a few minutes), then run the certbot command above for free HTTPS.' });
      port = 3001;
      const files = [];
      for (const c of scan.components) {
        const folder = `/var/www/myapp${c.dir ? '/' + c.dir : ''}`;
        const name = c.id;
        if (c.shape === 'static') {
          files.push({ name: `/etc/nginx/sites-available/${name}`, where: 'on the server', content: `server {\n  listen 80;\n  server_name YOUR-DOMAIN.COM;\n  root ${folder}/${c.commands.outputDir || '.'};\n  index index.html;\n  location / {\n    try_files $uri $uri/ /index.html;\n  }\n}\n` });
        } else if (c.lang === 'php') {
          files.push({ name: `/etc/nginx/sites-available/${name}`, where: 'on the server', content: `server {\n  listen 80;\n  server_name YOUR-DOMAIN.COM;\n  root ${folder}${c.docRoot && c.docRoot !== '.' ? '/' + c.docRoot : ''};\n  index index.php index.html;\n  location / {\n    try_files $uri $uri/ /index.php?$query_string;\n  }\n  location ~ \\.php$ {\n    include snippets/fastcgi-php.conf;\n    fastcgi_pass unix:/run/php/php-fpm.sock;\n  }\n}\n` });
        } else {
          const p = port++;
          const startCmd = clean(c.commands.start || '').replace(/\$PORT/g, String(p));
          if (c.lang === 'python') {
            files.push({ name: `/etc/systemd/system/${name}.service`, where: 'on the server', content: `[Unit]\nDescription=${clean(c.name)}\nAfter=network.target\n\n[Service]\nWorkingDirectory=${folder}\nEnvironmentFile=${folder}/.env\nEnvironment=PORT=${p}\nExecStart=${folder}/.venv/bin/${startCmd}\nRestart=always\nUser=www-data\n\n[Install]\nWantedBy=multi-user.target\n` });
          } else {
            const script = /^node\s+(\S+)$/.exec(startCmd);
            files.push({ name: 'ecosystem.config.js', where: folder, content: `module.exports = {\n  apps: [{\n    name: ${q(name)},\n    ${script ? `script: ${q(script[1])}` : `script: "npm", args: "start"`},\n    cwd: ${q(folder)},\n    node_args: "--env-file=.env",\n    env: { NODE_ENV: "production", PORT: ${p} },\n    max_restarts: 10,\n  }],\n};\n` });
          }
          if (c.shape !== 'worker') files.push({ name: `/etc/nginx/sites-available/${name}`, where: 'on the server', content: `server {\n  listen 80;\n  server_name YOUR-DOMAIN.COM;\n  location / {\n    proxy_pass http://127.0.0.1:${p};\n    proxy_http_version 1.1;\n    proxy_set_header Upgrade $http_upgrade;\n    proxy_set_header Connection "upgrade";\n    proxy_set_header Host $host;\n    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;\n    proxy_set_header X-Forwarded-Proto $scheme;\n  }\n}\n` });
        }
      }
      return { steps: finishSteps(scan, 'your server'), pre: steps, files };
    },
  },

  // ---------------------------------------------------------------- cPanel
  {
    id: 'cpanel', name: 'cPanel / shared hosting', aliases: ['cpanel', 'shared hosting', 'namecheap', 'hostinger', 'bluehost', 'godaddy', 'whogohost', 'truehost', 'qservers', 'web host', 'webhost', 'hostgator', 'siteground'], tagline: 'Traditional web hosting: best for PHP and static sites.',
    free: 'Paid shared plans (cheap). Node/Python support depends on the plan.',
    envFormat: 'dotenv',
    envHow: 'Node/Python: in the cPanel app page (Setup Node.js App / Setup Python App) add each variable in the "Environment variables" section. PHP: put a .env file in the project folder above public_html if possible.',
    fit(c) {
      if (c.shape === 'static') return { level: G, mode: 'public_html', why: 'Upload the files and you are done.' };
      if (c.lang === 'php') return { level: G, mode: 'public_html', why: 'Shared hosting is built for PHP (and MySQL).' };
      if (c.shape === 'worker') return { level: NO, mode: '', why: 'Shared hosting kills long-running background processes, so bots do not stay online. Use a VPS, Railway, Render or Fly.' };
      if (c.lang === 'node') return { level: OK, mode: 'Setup Node.js App', why: 'Works only if your plan has "Setup Node.js App" (CloudLinux/Passenger). Ask support if you do not see it.' };
      if (c.lang === 'python') return { level: OK, mode: 'Setup Python App', why: 'Works only if your plan has "Setup Python App". Flask/Django run through Passenger (WSGI), not gunicorn.' };
      return { level: NO, mode: '', why: 'Not supported on shared hosting.' };
    },
    build(scan, fit) {
      const steps = [];
            for (const c of scan.components) {
        const f = fit(c); if (!f || f.level === NO) continue;
        if (c.shape === 'static') {
          steps.push({ title: `Upload ${c.name}`, body: `${c.lang === 'static' ? 'cPanel > File Manager > public_html > Upload the ZIP > right-click > Extract. Make sure index.html sits directly in public_html.' : `Build on your computer first (${[c.commands.install, c.commands.build].filter(Boolean).join(' && ')}), then upload the contents of "${c.commands.outputDir}" (not the folder itself) into public_html.`}` });
          if (c.spa) steps.push({ title: 'Fix page refresh (SPA routing)', body: 'Add the generated .htaccess next to index.html so deep links do not 404.' });
        } else if (c.lang === 'php') {
          steps.push({ title: `Upload and prepare ${c.name} (PHP)`, body: `1. File Manager > upload the ZIP and extract it${c.laravel ? ' OUTSIDE public_html (for example /home/USER/app)' : ' into public_html'}.\n${c.laravel ? '2. Point the domain\'s document root to app/public (cPanel > Domains), or copy the contents of "public" into public_html and edit index.php paths.\n3. ' : '2. '}Database: cPanel > MySQL Databases (or MySQL Database Wizard): create a database + user and add the user to the database with all privileges. Use host "localhost".\n${c.laravel ? '4. Terminal (if available): composer install --no-dev && php artisan migrate --force\n' : ''}Composer packages: run "composer install --no-dev" in cPanel Terminal, or run it on your computer and upload the vendor folder.` });
        } else if (c.lang === 'node') {
          steps.push({ title: `Create the Node.js app for ${c.name}`, body: `cPanel > Setup Node.js App > Create Application.\n• Node.js version: ${(c.runtime && c.runtime.suggested) || '20'}\n• Application mode: Production\n• Application root: the folder you extracted ${where(c)} into\n• Application URL: your domain\n• Application startup file: ${c.entry || 'server.js'}\nThen press "Run NPM Install" and Restart. (Do not upload node_modules; cPanel makes its own.)` });
        } else if (c.lang === 'python') {
          steps.push({ title: `Create the Python app for ${c.name}`, body: `cPanel > Setup Python App > Create Application.\n• Python version: ${(c.runtime && c.runtime.suggested) || '3.11'}\n• Application root: the extracted folder\n• Startup file: passenger_wsgi.py (create it, see generated file)\n• Entry point: application\nThen add requirements.txt under "Configuration files" and press Run Pip Install, then Restart.` });
        }
        if (c.shape !== 'static') steps.push(envStep(c, this.envHow));
      }
      return {
        steps: finishSteps(scan, 'your host', [{ title: 'Turn on free HTTPS', body: 'cPanel > SSL/TLS Status > Run AutoSSL for your domain.' }]),
        pre: steps,
        files: [
          ...scan.components.filter((c) => fit(c).level !== NO && c.shape === 'static' && c.spa).map(() => ({ name: '.htaccess', where: 'next to index.html', content: 'RewriteEngine On\nRewriteBase /\nRewriteRule ^index\\.html$ - [L]\nRewriteCond %{REQUEST_FILENAME} !-f\nRewriteCond %{REQUEST_FILENAME} !-d\nRewriteRule . /index.html [L]\n' })),
          ...scan.components.filter((c) => fit(c).level !== NO && c.lang === 'python' && c.framework === 'flask').map((c) => {
            const mod = (c.commands.start.match(/gunicorn\s+"?([\w.]+)(?::|\s)/) || [, 'app'])[1];
            const obj = (c.commands.start.match(/gunicorn\s+"?[\w.]+:(\w+)/) || [, 'app'])[1];
            return { name: 'passenger_wsgi.py', where: c.dir || 'application root', content: `from ${mod} import ${obj} as application\n` };
          }),
        ],
      };
    },
  },

  // ---------------------------------------------------------------- Docker (any container host)
  {
    id: 'docker', name: 'Docker (any container host)', aliases: ['docker', 'container', 'kubernetes', 'k8s', 'cloud run', 'google cloud run', 'azure', 'portainer', 'coolify', 'dokploy', 'caprover'], tagline: 'Package once, run anywhere that runs containers.',
    free: 'Depends on where you run the container.',
    envFormat: 'dotenv',
    envHow: 'Pass the variables when you start the container:  docker run --env-file .env ...  (or the "environment" section of docker-compose).',
    fit() { return { level: G, mode: 'Container', why: 'Packaged by the generated Dockerfile.' }; },
    build(scan, fit) {
      const steps = [{ title: 'Install Docker', body: 'Install Docker Desktop (Windows/Mac) or Docker Engine (Linux) and check:', code: 'docker --version' }];
      steps.push(...servicesSteps(scan));
      for (const c of scan.components) {
        const port = c.shape === 'static' ? 80 : (c.defaultPort || 3000);
        steps.push({ title: `Build and run ${c.name}`, body: `Add the generated Dockerfile (and .dockerignore${c.shape === 'static' ? ', nginx.conf' : ''}) to ${where(c)}, then:`, code: `cd ${dirArg(c)}\ndocker build -t ${c.id} .\ndocker run -d --name ${c.id} --restart unless-stopped --env-file .env -p ${port}:${port} ${c.id}` });
        steps.push(envStep(c, this.envHow));
      }
      if (scan.components.length > 1) steps.push({ title: 'Run everything together (optional)', body: 'Use the generated docker-compose.yml:', code: 'docker compose up -d --build' });
      steps.push({ title: 'Put the image on a host', body: 'Container hosts (Google Cloud Run, Azure Container Apps, Fly, Koyeb, Coolify...) take the same image: push it to a registry (docker push) or connect the repo, and set the same environment variables there.' });
      const files = dockerFiles(scan, () => true, '');
      if (scan.components.length > 1) {
        const svc = scan.components.map((c) => { const p = c.shape === 'static' ? 80 : (c.defaultPort || 3000); return `  ${c.id}:\n    build: ${c.dir ? './' + c.dir : '.'}\n    restart: unless-stopped\n    env_file: ${c.dir ? './' + c.dir + '/' : './'}.env\n    ports:\n      - "${p + (c.shape === 'static' ? 8000 : 0)}:${p}"`; }).join('\n');
        files.push({ name: 'docker-compose.yml', where: 'project root', content: `services:\n${svc}\n` });
      }
      return { steps: finishSteps(scan, 'your container host'), pre: steps, files };
    },
  },
];

function dockerFiles(scan, filter, note) {
  const out = [];
  for (const c of scan.components) {
    if (!filter(c)) continue;
    if (c.lang === 'docker') continue;
    if (c.dockerfile && !scan.__forceDockerfile) {
      out.push({ name: 'Dockerfile', where: c.dir || 'project root', content: dockerfile(c), note: `You already have a Dockerfile (${c.dockerfile.path}). This generated one is only a reference; keep yours if it works.` });
    } else out.push({ name: 'Dockerfile', where: c.dir || 'project root', content: dockerfile(c), note: note ? `Needed ${note}.` : '' });
    if (c.shape === 'static') out.push({ name: 'nginx.conf', where: c.dir || 'project root', content: NGINX_CONF });
    out.push({ name: '.dockerignore', where: c.dir || 'project root', content: DOCKERIGNORE });
  }
  return out.filter((f) => f.content);
}

// ------------------------------------------------------------ public API
function buildGuides(scan) {
  const comps = scan.components;
  return HOSTS.map((h) => {
    const fits = comps.map((c) => ({ c, f: h.fit(c) }));
    let cautions = [];
    const reasons = [];
    for (const { c, f } of fits) {
      reasons.push({ level: f.level, component: c.name, mode: f.mode, text: f.why });
      if (f.level !== NO) cautions = cautions.concat(cautionList(c, h.id));
    }
    let levels = fits.map((x) => x.f.level);
    // cautions can lower "great" to "ok"
    const downgraded = cautions.some((x) => x.level === 'warn');
    const anyNo = levels.includes(NO);
    const allNo = levels.every((l) => l === NO);
    let verdict;
    if (!comps.length) verdict = NO;
    else if (allNo) verdict = NO;
    else if (anyNo) verdict = 'partial';
    else if (levels.every((l) => l === G) && !downgraded) verdict = G;
    else verdict = OK;

    const modeOf = (c) => h.fit(c);
    let built = { steps: [], pre: [], files: [] };
    if (verdict !== NO) built = h.build.call(h, scan, modeOf);
    const summary = {
      great: `Good fit. ${comps.length > 1 ? 'Every part' : 'Your project'} can run on ${h.name}.`,
      ok: `Works, with things to watch. See the notes below.`,
      partial: `Only part of the project fits ${h.name}. The parts that do not fit need a different host.`,
      no: `Not a good fit for this project on ${h.name}.`,
    }[verdict];
    const alternatives = verdict === NO || verdict === 'partial' ? ['render', 'railway', 'vps'].filter((x) => x !== h.id) : [];
    return {
      id: h.id, name: h.name, aliases: h.aliases, tagline: h.tagline, free: h.free, envFormat: h.envFormat, envHow: h.envHow,
      verdict, summary, reasons, cautions, alternatives,
      steps: [...built.pre, ...built.steps].map((s) => ({ title: clean(s.title), body: s.body || '', code: s.code || '' })),
      files: dedupeFiles(built.files),
    };
  });
}

function dedupeFiles(files) {
  const seen = new Set();
  return files.filter((f) => { const k = `${f.where}|${f.name}`; if (seen.has(k)) return false; seen.add(k); return true; }).map((f) => ({ name: f.name, where: f.where || '', content: f.content, note: f.note || '' }));
}

module.exports = { buildGuides, HOSTS, dockerfile, renderYaml };
