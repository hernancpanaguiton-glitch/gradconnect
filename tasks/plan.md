# Implementation Plan: Panel Remarks and Integration Testing

Source: CCS Oral Defense & Manuscript Evaluation Report (Panel 1 and Panel 2 remarks), plus the team's request for an Integration Testing table. Task checklist: `tasks/todo.md`.

Status: **waiting for approval. Nothing has been implemented.**

## Overview

Make registration verify people automatically from an ID, fix skill gap analysis, and strengthen the dean's dashboard, recommendations and career progression. Then update a copy of the manuscript to match what was built and tested.

## What the panel asked, and what exists today

| Remark | Today | Task |
|---|---|---|
| P1: valid requirements in registration | Name, email, password and role only | 1–5 |
| P2-1: account verification for Admin and Staff | An admin approves with nothing to check | 1–4 |
| P1: why so many actors; "register as teacher" | 7 roles, none is teacher. Nearest is Department Head | 5, 14 |
| P2-3: Skill Gap Analysis not working | Uploading a résumé never starts matching (see below) | 6, 7 |
| P1: recommend talents that match the employer's requirement | A matches page exists, but only fills after a manual click | 6, 8 |
| P1: jobs recommended to you (user dashboard) | Separate page; not on the dashboard | 8 |
| P1: dean's dashboard | Has graduate total, employment rate, related employment and placement by program. Lacks employed/unemployed counts, response rate and skills | 9 |
| P2-4: only information relevant to the user's department | Reports are scoped. Announcements, events and surveys have no college setting | 10 |
| P1, P2-6: career progression from résumés, with achievements | Lists hand-typed jobs only. Achievements do not exist | 11, 12 |
| P1: strengthen skill mapping | Totals across all matches; no view against one target job | 7 |
| P2-2: use case diagrams must not have a middle entity | Figures 20 and 27 route every actor through a "User" actor | 14 |
| P2-5: proper survey format | Not clear which survey | 16 (blocked) |
| Team: Integration Testing | **Table 21 already exists** with 17 cases, but lacks Proponent and Expected Result | 13, 15 |
| Chairman: 3-page document | Believed to be the one in `docs/superpowers/plans/2026-12-02-panel-revisions.md` | Open question 1 |

**Likely cause of the skill gap failure.** The page reads `job_match_results`. The only code that starts scoring for a graduate is the refresh on the Recommendations page (`Api/JobMatchController`). Uploading a résumé only creates its embedding, so a new graduate is told to "check back once matching finishes" for matching that never started. Also, when AI scoring fails, the match is saved without skills and the page looks empty. This comes from reading the code; Task 6 starts by reproducing it.

## Decisions

Chosen by the team:
1. Verification is automatic: the AI reads an ID photo, and the result is checked against an official ID list uploaded by an admin.
2. Admin accounts also need one click from an existing admin.
3. Failed checks: up to 3 attempts, then the admin queue. An AI outage goes straight to the queue.
4. Jobs found in a résumé are reviewed by the graduate before saving.
5. Keep 7 roles and justify them. Show Department Head as "Dean / Department Head".

Design choices that follow:
- **The AI only reads; PHP decides.** The AI returns document type, campus, ID number, name and category. Code compares them, so text written on an image cannot talk its way to approval.
- **The list carries the allowed role.** The sample UCLM ID shows a category ("COLLEGE FACULTY") but no office or position. Without a role column, any faculty member could register as a Dean. CSV columns: `id_number, last_name, first_name, role, college_code`.
- **Format from the sample ID:** University of Cebu, Lapu-Lapu & Mandaue Campus; `ID NO.` with 6 digits; `LASTNAME, FIRSTNAME M.`. Names compare without case, accents or middle initial. Student ID format still needs a sample.
- **Each ID number works once.** `users.id_number` is already unique.
- **Employers are not on the list.** The AI checks that the company name on the business permit matches the one typed. A forged permit could pass, so this goes in the manuscript's limitations. An admin can still suspend the account.
- **Email confirmation applies to everyone.** Staff skip it today because an admin reviewed them; that reason is gone.
- **Photos are private and short-lived.** Stored on the private disk, deleted on a decision, and purged after 30 days if still queued. Only the outcome is kept.
- **Existing accounts are not affected.**

## Dependency graph

```
1 ID list ──► 2 ID reader ──► 3 Staff/graduate sign-up ──► 4 Retry + admin queue ──► 5 Employers, role text
6 Matching starts itself ──► 7 Skill gap + mapping
                         └─► 8 Dashboard recommendations
9 Dean dashboard      10 College audience      11 Achievements ──► 12 Résumé import
All of the above ──► 13 Integration tests ──► 14–17 Manuscript ──► 18 Release
```

6, 9, 10 and 11 can start in any order. Migrations go in one at a time.

## Risks

| Risk | Impact | Mitigation |
|---|---|---|
| The school will not release an ID list | High | Ask first. Everything still works without it, but every sign-up goes to the admin queue |
| ID photos go to an outside AI (Gemini) | High | Say so in the consent text and Privacy page. Check the key's plan and data terms before launch; free plans may allow use of submitted data |
| AI misreads a number | Medium | Number must match both what was typed and the list; otherwise retry |
| Fake ID using real details | Medium | One account per ID number, confirmed email, admin can suspend. State it as a limitation |
| Automatic matching uses more AI quota (up to 20 calls per résumé or posting) | Medium | Keep the existing time budget; skip a run already queued for the same record |
| Manuscript and system drift apart | High | Manuscript work starts only after Checkpoint C |
| Real IDs leaking into the public repo | High | Tests use made-up IDs. No real ID photo or list is ever committed |

## Open questions

1. Is the Chairman's 3-page document the same one handled in the December 2 revisions? If not, please send it.
2. Can the school provide the ID list, at least for staff and current students?
3. Please send a sample student ID, with personal details covered. What can alumni without one use: alumni ID, diploma or transcript?
4. Which survey did Panel 2 mean, and is there a sample of the format?
5. "Job rates" on the dean's dashboard is read as the employment rate per program. Is that right?
6. When is the recheck? If it is close, do Tasks 1–9 and 13–15 first.
