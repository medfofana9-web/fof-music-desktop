// Problem reports from FOF Music (ui/src/lib/report.ts) -> problems.json, for .github/workflows/health.yml.
// Reads the shared app_reports table (the same one the older web app reports to) and keeps only this
// app's rows (platform fof-mac or fof-iphone). Writes [{ title, body }].
import { writeFileSync } from 'node:fs';

const SB = 'https://ixfusgtcorctjgzjylaj.supabase.co';
const KEY = 'sb_publishable_5XiaUirw_wLmm6lk67ltyA_wnBRSNdj';
// GitHub often skips scheduled runs, so reach back to the last successful check (SINCE), up to 48 h.
const lastOk = Date.parse(process.env.SINCE || '');
const HOURS = Math.max(Number(process.env.HOURS || 2), lastOk ? Math.min(48, Math.ceil((Date.now() - lastOk) / 36e5)) : 0);
const problems = [];
const add = (title, body) => { if (!problems.some((p) => p.title === title)) problems.push({ title: title.slice(0, 120), body }); };
const PLATFORM = { 'fof-mac': 'Mac', 'fof-iphone': 'iPhone' };

try {
	const since = new Date(Date.now() - HOURS * 36e5 - 5 * 6e4).toISOString();
	const url = `${SB}/rest/v1/app_reports?select=*&platform=in.(fof-mac,fof-iphone)&created_at=gt.${since}&order=created_at.desc&limit=500`;
	const r = await fetch(url, { headers: { apikey: KEY, Authorization: 'Bearer ' + KEY } });
	if (!r.ok) throw new Error(`reports ${r.status} ${(await r.text()).slice(0, 200)}`);
	const by = new Map();
	for (const x of await r.json()) {
		if (x.kind === 'test') continue;
		const g = by.get(x.sig) || { ...x, n: 0, where: new Set(), versions: new Set() };
		g.n++; g.where.add(PLATFORM[x.platform] || x.platform); g.versions.add(String(x.version).slice(0, 12));
		by.set(x.sig, g);
	}
	for (const g of by.values())
		add(`[report] ${g.message}`, [
			`**Seen ${g.n}× in the last ${HOURS} h** on ${[...g.where].join(', ')} · builds ${[...g.versions].join(', ')}`,
			`Kind: ${g.kind} · screen: \`${g.route || '-'}\` · online: ${g.online}`,
			g.detail ? '```\n' + g.detail + '\n```' : '',
			`Signature: \`${g.sig}\``
		].filter(Boolean).join('\n\n'));
} catch (e) {
	add('[health] Problem reports could not be read', String(e?.message || e));
}

// The table takes notes without an account, so one check never opens more than ten issues.
problems.splice(10);
writeFileSync('problems.json', JSON.stringify(problems, null, 1));
console.log(problems.length ? problems.map((p) => '- ' + p.title).join('\n') : 'All clear');
