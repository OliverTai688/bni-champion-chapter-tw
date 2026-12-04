import { taipeiDateKey } from '@/lib/tbx/labels';
import { zipStore } from '@/lib/zip-store';
import { exportName, knownNames, skillMarkdown, skillsBundle, skillsManifest } from '@/server/a-qi/skill-export';
import { getSkill, isSkillId } from '@/server/a-qi/skills';
import { isLeader } from '@/server/tbx/viewer';

/**
 * Exports 阿麒's skills (leaders only):
 * - no query: a zip with one SKILL.md folder per skill, skills.json and a README
 * - ?format=json: the manifest
 * - ?skill=<id>: one SKILL.md, shown in the browser
 */
export async function GET(request: Request) {
  if (!(await isLeader())) {
    return Response.json({ error: 'unauthorized', message: '需要領導團隊權限。' }, { status: 401 });
  }
  const url = new URL(request.url);
  const skillId = url.searchParams.get('skill');
  const date = taipeiDateKey();
  const headers = { 'Cache-Control': 'no-store' };
  const names = await knownNames();

  if (skillId) {
    if (!isSkillId(skillId)) return Response.json({ error: 'not_found', message: '找不到這項技能。' }, { status: 404 });
    const skill = getSkill(skillId);
    return new Response(skillMarkdown(skill, names, date), {
      headers: {
        ...headers,
        // text/plain so the browser shows it instead of downloading.
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Disposition': `inline; filename="${exportName(skill)}-SKILL.md"`,
      },
    });
  }
  if (url.searchParams.get('format') === 'json') {
    return Response.json(skillsManifest(names, date), { headers });
  }
  const zip = zipStore(skillsBundle(names, date));
  return new Response(zip.buffer as ArrayBuffer, {
    headers: {
      ...headers,
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="a-qi-skills-${date}.zip"`,
    },
  });
}
