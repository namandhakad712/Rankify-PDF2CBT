// Public links used across the UI. Keep them here so a link change is one edit.

/** Public Gemini skill/Gem short link (owner-managed redirect).
 *  The owner updates the destination from the dashboard — do not change the URL. */
export const SKILL_SHARE_URL = "https://ishortn.ink/gemini-gem"

/** Repo folder containing the importable SKILL.md (fallback/offline path). */
export const SKILL_REPO_URL =
  "https://github.com/namandhakad712/Rankify-PDF2CBT/tree/main/skills/rankify-pdf-extract"

/** What the "Open skill" button actually opens. */
export const SKILL_URL = SKILL_SHARE_URL || SKILL_REPO_URL

/** True when a real share link exists (hides "import it yourself" copy). */
export const HAS_SKILL_SHARE = SKILL_SHARE_URL.length > 0

/** Where a user imports a raw SKILL.md if the share link is unavailable. */
export const GEMINI_SKILLS_URL = "https://gemini.google.com/skills"

/** Tutorial video. */
export const TUTORIAL_URL = "https://www.youtube.com/watch?v=VQVJe_dz6AQ"
