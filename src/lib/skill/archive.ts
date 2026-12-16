import fs from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";
import { getConfig, type AppConfig } from "@/lib/config";

export async function buildSkillZipBuffer(
  cfg: AppConfig = getConfig()
): Promise<Buffer> {
  const skillRoot = path.resolve(/*turbopackIgnore: true*/ process.cwd(), "skill-v2");
  const [skillMdRaw, burmeseCraftMd] = await Promise.all([
    fs.readFile(path.join(skillRoot, "SKILL.md"), "utf8"),
    fs.readFile(path.join(skillRoot, "references", "burmese-craft.md"), "utf8"),
  ]);

  const trimmedSkill = skillMdRaw.trimEnd();
  const tailoredSkillMd = `${trimmedSkill}

---

## Your Connected Sar Oak Sin Server

- **MCP Server URL:** \`${cfg.mcpResourceUrl}\`
- **Connector Name:** \`${cfg.mcpConnectorName}\`
- **Web Bookshelf:** \`${cfg.publicBaseUrl}\`

In Gemini Web → **Settings / Custom Connectors**, connect the MCP URL above, sign in with your allowed Google account, and instruct Gemini using this skill package.
`;

  const zip = new JSZip();
  zip.file("sar-oak-sin/SKILL.md", tailoredSkillMd);
  zip.file("sar-oak-sin/references/burmese-craft.md", burmeseCraftMd);

  return zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 9 },
  });
}
