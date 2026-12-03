# Panel Revisions Plan (after the oral defense)

Source: the panel's three handwritten-annotated pages, signed by Analou Cag-ong.

The panel's comments touch three places, and each one is fixed in a different way:

- **A. The main manuscript** (the team's Word file, with the TOC, Dedication, Chapter III and Figures 1–56). It is **not in this repository**. These fixes are made by hand in Word.
- **B. The Manuscript Additions document**, built by `docs/manuscript/build` (`npm run build`). Changes go into its source files.
- **C. The live system** (gradconnect.tech), for the demo the panel wants to see.

---

## A. Main manuscript (Word, edited by hand)

### A1. Regenerate the TOC, List of Tables and List of Figures (panel item 2.1)
Every page number in Chapter III is wrong by 2–8 pages (AI System Architecture 52→50, Storyboard 71→68, Database Design 93→90, Network Design 141→135, List of Modules 150→143, Testing Phase 167→161, User Guide 193→188). The cause is a TOC that was typed, or not updated, after the Additions were pasted in.
1. Make every chapter and section title a Heading 1/2/3 style.
2. Make every table and figure caption a real Word caption (References → Insert Caption), so the numbers are `SEQ Table` / `SEQ Figure` fields and not typed text.
3. Delete the typed TOC and lists, and insert them again with References → Table of Contents / Insert Table of Figures.
4. Select all (Ctrl+A), press F9, and choose "Update entire table".
5. Add the Dedication (p. v) to the TOC. It appears once it has a heading style.

This one step also fixes the **skipped numbers** (Tables 51, 55, 56; Figures 50–55) and the **duplicate Figure 49** (Sign-in page p. 195 / Local Map p. 229), because field numbering cannot skip or repeat. **B1** makes the pasted-in Additions use fields too, so they renumber with the rest of the manuscript.

### A2. Leftover template and placeholder text (panel item 2.3)
- **Table 5, Admin Dashboard (p. 89).** It lists "Camera System Icon Button", "Door Icon Button" and other items that are not in Figure 42. Rewrite the table from the real Admin Dashboard screenshot, or delete it.
- **Table 57, Acceptance Testing (p. 187).** The User Interface/Experience row repeats "System has the necessary security features". Replace it with a UI/UX description, for example "The interface is easy to navigate and consistent across modules."
- **p. 143 intro.** Delete the internal note "Modules added since the proposal have no proponent yet…". Fill in the proponents first (see **B3**).

### A3. Minor inconsistencies (panel item 2.4)
- **Dedication.** Change "Ms. Janette Q. Tanquis" to "Dr." This was already listed in our Corrections page. Confirm it was applied.
- **Typographical errors.** "forggotten" in Figures 20–21; "assesment" in Figure 29; "opportuniites" in Figure 16; "v ict" in Table 23 should be "verdict". The figures are images, so fix them in the source diagram (draw.io or Figma) and export them again.
- **"AI" vs "Al".** Use Find & Replace with Match case and Whole words to change "Al" to "AI". Check each match by hand, because "Al" is also a real word in some names.
- **Chapter III tense.** Change proposal-stage future tense to past tense: "will present" becomes "presents" or "presented", and "The researchers will test" becomes "The researchers tested". Search for " will " in Chapter III only.

---

## B. Manuscript Additions document (this repository)

### B1. Captions as Word fields, so numbering survives the merge
`lib/numbering.mjs` (`createTableCounter(start = 6)`) writes table numbers as fixed text that starts at 6. When the team pastes the Additions into the main manuscript, the numbers collide with its own and skip. Change captions to emit `SEQ Table` / `SEQ Figure` fields (the `docx` package's `SequentialIdentifier`), keep the current number as the cached value, and update `test/` to match. Word then renumbers on F9 after the paste.

### B2. Alpha and Acceptance results (panel item 2.2)
`sections/templates.mjs` still has «TO FILL» blanks: the number of testers, the dates, the sponsor, the ratings and the Accept/Reject column. **This needs real data from the team's testing sessions.** No figures will be made up. Once the tally sheets are in hand:
- Add `data/alpha-results.json` (per-criterion ratings from each tester) and `data/acceptance-results.json` (Accept/Reject and a comment for each criterion).
- Compute the weighted means and their verbal interpretation in the section (the same pattern as `sections/survey.mjs`), and write a short interpretation paragraph for each table.

### B3. Proponents for the modules added since the proposal
`sections/modules.mjs:152` and `sections/cover.mjs:13` print the "for the Project Manager to assign" note, and highlight the cells. Get the names from the Project Manager, fill them into `data/modules.json`, and remove the note and the highlight.

### B4. Add the panel's items to the Corrections page
Extend `sections/corrections.md` with the panel's A2 and A3 items, so the adviser can check them all on one page.

### B5. Embedding provider: make the manuscript match what runs
The manuscript (`sections/network.md:10`, `sections/tech-stack.md:40`) and the panel both say **Gemini** embeddings. Since commit a89486d, the system can also embed with **Ollama / nomic-embed-text**, also 768-dimensional. Check which provider gradconnect.tech has set (`AI_EMBEDDING_PROVIDER`) and make the text say exactly that. Otherwise the live demo contradicts the manuscript in front of the panel.

### B6. Unit test IDs: answer the panel by the IDs they read
The panel cites **U57** (non-PDF renamed to .pdf) and **U97** (partner downloads a non-applicant's résumé). In the current `data/unit-cases.json` those tests are **U64** ("Upload an image renamed to .pdf") and **U104** ("Download the résumé of someone who did not apply"). U57 and U97 are now different tests. Decide one of the following:
- keep the numbering the panel saw, or
- keep the new numbering and give the old and new IDs in the response to the panel.

Then rebuild (`npm test && npm run build`).

---

## C. Live system demo (gradconnect.tech)

Each item below is already built. The work is to rehearse it on the live site with fresh accounts, and to fix anything that fails.

| # | Panel asks | Where it is in the code | To do before the demo |
|---|---|---|---|
| 1 | Upload a **new** résumé → queue extracts the text → 768-number vector → cosine similarity + Groq/Gemini score | `Jobs/GenerateResumeEmbedding`, `ScoreJobMatchesForProfile`, `Services/FileTextExtractor`, `ResumeMatchingService`; Admin → Platform Status (`/admin/platform-status`) | Confirm the queue container is running on the server. Do one dry run with a résumé that is not in the seed data, and watch Platform Status. |
| 2 | Groq fails → Gemini fallback, no crash | `Services/AiChatClient.php:54` loops `callGroq` → `callGemini`. When both fail it returns `null`. | Rehearse on a **local** copy with a wrong `GROQ_API_KEY`, never on the live site. Be ready to explain what happens when both keys are missing. |
| 3 | Skill gap with an alias (JS = JavaScript) → linked learning resource | `Services/SkillGapAnalyzer`, `Models/SkillAlias`, `Services/LearningResourceMatcher` | Make sure a "JS" alias and at least one JavaScript learning resource exist on the live site. |
| 4 | A tracer question mapped to a profile field updates the profile and the Department Head's analytics | `SurveyController`, `SurveyResponseController`, `Models/SurveyQuestion` | Rehearse the whole loop: Alumni Affairs creates the question → an alumnus answers → the profile changes → the Department Head's report changes. |
| 5 | A Department Head sees only their own college | `EmployabilityReportController`, `ProgramOutcomesController`, `Services/ReportService` (department scoping) | Demo with a CCS Department Head, then try another college's data. |
| 5b | A partner cannot download a non-applicant's résumé | `CandidateController::resume`; `tests/Feature/CandidateViewTest.php:115` and `:130` | Show the 403 response. Point to the passing test. |
| 6 | A non-PDF renamed to .pdf is rejected | `Rules/ResumeFileContent.php` (checks the file's bytes, not its extension); `tests/Feature/ResumeUploadTest.php:139` | Upload a .jpg renamed to .pdf in the demo. Note that .docx and .txt are also accepted, and that the manuscript should say so. |

---

## Order of work

1. **Ask the team for:** the main manuscript .docx, the Alpha and Acceptance tally sheets, the names of the new-module proponents, the embedding provider set on gradconnect.tech, and their choice on test IDs.
2. B1, B4, B5, B6 (code only, no data needed). Then `npm test`, `npm run build`.
3. B2, B3 once the data arrives.
4. Merge the Additions into the main manuscript, then do A1 last, because the page numbers move with every other edit. A2 and A3 go before A1.
5. C: rehearse on gradconnect.tech in the days before the panel's re-check.
