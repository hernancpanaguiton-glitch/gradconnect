# Tasks: Panel Remarks and Integration Testing

Plan and reasons: `tasks/plan.md`. Sizes: S = 1–2 files, M = 3–5 files (tests not counted).

Every code task also passes both suites:
`docker compose run --rm --build php-tests` and `docker compose run --rm frontend-tests`.
Never run the PHP tests inside the running `app` container.

## Phase A: Verified registration

### [x] Task 1: Admin uploads the official ID list (M)
- [x] An admin uploads a CSV (`id_number, last_name, first_name, role, college_code`) and sees how many rows were added, updated and rejected, with reasons
- [x] Uploading again updates rows and never duplicates them; only admins can open the page
- **Verify:** feature test with good, duplicate and broken rows; upload a made-up list by hand
- **Depends on:** none
- **Files:** migration and model for the list, Admin controller, Admin page, route and menu link

### [x] Task 2: Read an ID photo and decide (M)
- [x] `AiChatClient` accepts an image and returns type, campus, ID number, name and category
- [x] A plain PHP check returns verified, mismatch, unreadable or unavailable, comparing the reading with the typed details and the list, including the role
- [x] "LASTNAME, FIRSTNAME M." matches separately typed names; a wrong role, a used number or another campus never passes
- **Verify:** unit tests for every outcome with the AI faked; one manual run with a real ID that is not saved to the repo
- **Depends on:** 1
- **Files:** `app/Services/AiChatClient.php`, new `IdVerificationService.php`, `config/services.php`

### [x] Task 3: Graduates and staff register with an ID (M)
- [x] The form asks for ID number and photo (JPG or PNG, 5 MB limit, content checked), plus program and graduation year for graduates
- [x] A match on the list activates the account with no admin action; a Dean's college comes from the list
- [x] An Admin account that passes still waits for an existing admin
- [x] All roles confirm their email; the photo is deleted after the decision
- **Verify:** registration tests for each role; sign up by hand as a student, a Dean and an Admin
- **Depends on:** 2
- **Files:** `RegisterRequest.php`, `RegisteredUserController.php`, `Register.tsx`, verification job, migration

### [x] Task 4: Retry, then the admin queue (M)
- [x] The applicant sees the status and reason, and can upload again up to 3 times; the message never reveals who is on the list
- [x] After 3 failures, or if the AI is down, an admin sees the photo beside Approve and Reject
- [x] Photos older than 30 days are purged; only admins can open one
- **Verify:** tests for the limit, an AI outage, photo access and the purge
- **Depends on:** 3
- **Files:** verification status page and controller, `Admin/UserController.php`, `UserEdit.tsx`, scheduled purge

### [x] Task 5: Employer requirements and role wording (M)
- [x] Industry Partners give company name and permit number and upload the permit; a company name match activates the account
- [x] Each role on the form has one line on who it is for; Department Head reads "Dean / Department Head"
- [x] The Privacy page covers ID photos, AI reading and deletion
- **Verify:** partner registration tests; read the form on a phone-sized screen
- **Depends on:** 3
- **Files:** `Register.tsx`, `RegisterRequest.php`, `lib/roles.ts`, `Roles.php`, `Privacy.tsx`

### Checkpoint A
- [x] All tests pass and the build is clean
- [x] Security review of the sign-up path
- [ ] Team tries all 7 roles locally

## Phase B: Matching, skill gap and dashboards

### [x] Task 6: Matching starts by itself (S)
- [x] The skill gap failure is reproduced first with a failing test: upload a résumé, then open Skill Gap
- [x] Uploading, building or switching the primary résumé, or changing the profile, scores jobs; publishing or editing a posting scores candidates
- [x] One change queues one run
- **Verify:** that test passes; on a fresh account, upload a résumé and see gaps without pressing refresh
- **Depends on:** none
- **Files:** `ResumeController.php`, `ResumeBuilderController.php`, `GraduateProfileController.php`, `JobPostingController.php`

### [x] Task 7: Skill gap works without AI scores, and maps to a target job (M)
- [x] When AI scoring is missing, gaps come from the job's required skills against the graduate's skills, respecting aliases (JS = JavaScript)
- [x] The page says whether matching is running, finished or failed
- [x] A graduate picks a target job and sees each skill as have or missing, with learning resources
- **Verify:** analyzer tests with and without AI scores
- **Depends on:** 6
- **Files:** `SkillGapAnalyzer.php`, `SkillGapController.php`, `SkillGap.tsx`

### [x] Task 8: Recommendations on the dashboards (M)
- [x] Students and alumni see "Jobs recommended to you" with their top 5 open jobs and scores
- [x] Employers see "Recommended talents" with the top candidates across their open postings
- [x] Both honour the minimum score setting and the existing limits on candidate details
- **Verify:** dashboard tests for each role, including no matches yet
- **Depends on:** 6
- **Files:** `DashboardController.php`, `StudentDashboard.tsx`, `AlumniDashboard.tsx`, `IndustryPartnerDashboard.tsx`

### [x] Task 9: Dean's dashboard (S)
- [x] Shows employed and unemployed counts, survey response rate, employment rate per program, and top skills and skill gaps
- [x] Every figure covers only the dean's college and agrees with the Employability Report, by reusing `ReportService`
- **Verify:** test with two colleges that nothing from the other appears
- **Depends on:** none
- **Files:** `DashboardController.php`, `DepartmentHeadDashboard.tsx`

### [x] Task 10: College audience for announcements, events and surveys (M, done one at a time)
- [x] Staff can address an item to one college; blank means everyone, so existing items are unchanged
- [x] Graduates and deans see only their college's items and general ones, in lists, search and notifications
- **Verify:** visibility tests with two colleges for each of the three
- **Depends on:** none
- **Files:** one migration, then the model, controller and form for each item

### Checkpoint B
- [x] All tests pass
- [x] Demo from a new account: upload résumé, see gaps, recommended jobs, then the employer's recommended talents

## Phase C: Career progression

### [x] Task 11: Achievements and progression summary (M)
- [x] Graduates can add, edit and delete achievements (title, issuer, date)
- [x] Career Progression shows jobs and achievements on one timeline, with total experience and time to first job
- [x] Achievements are included in the personal data export
- **Verify:** tests for ownership and for overlapping or undated jobs
- **Depends on:** none
- **Files:** migration and model, controller, `CareerProgressionController.php`, `CareerProgression.tsx`

### [x] Task 12: Find jobs and achievements in an uploaded résumé (M)
- [x] After an upload, the AI lists jobs and achievements; nothing is saved until the graduate confirms, and each can be edited first
- [x] Entries already on the profile are not offered again
- [x] If the AI is down, the upload still works
- **Verify:** tests with a faked AI reply, including missing dates; manual run with `tests/Fixtures/sample-resume.pdf`
- **Depends on:** 11
- **Files:** extraction service, job, controller, review panel in `CareerProgression.tsx`

### [x] Task 13: Integration tests for the new flows (S)
- [x] Tests cover: ID list to registration, registration to login, failed check to admin queue, résumé to skill gap, posting to recommended talents, résumé to career progression, survey to dean's dashboard
- [x] Each test maps to one row of the manuscript table
- **Verify:** full run saved as the evidence for Table 21
- **Depends on:** 1–12

### Checkpoint C
- [x] All tests pass; system features are frozen before manuscript work

## Phase D: Manuscript

Work on a new copy of `GRADCONNECT-For-Checking-Revised.docx`. The original stays untouched.

### [x] Task 14: Use case diagrams and actors (M)
- [x] Figures 20 and 27 connect each actor directly to its use cases, with no "User" in the middle
- [x] Figures 21, 22 and 26 name the actual actors, and Figure 22 shows the new registration
- [x] Figure 25: the mail service links to "Send approval notification", not "Record audit log"
- [x] A short table explains why each of the 7 actors is needed and that faculty are not a separate role
- **Verify:** check each figure against its use case text and the system
- **Depends on:** Checkpoint C

### [x] Task 15: Integration Testing table (S)
- [x] Table 25 (was 21; four tables were added before it) uses the sample's columns: Proponent, Test Case ID (INT-001...), Module 1, Integration Process, Module 2, Pre-condition, Expected Result, Result, Remarks
- [x] The 17 existing cases are kept and the Task 13 cases added
- [x] Proponents come from the List of Modules, using Module 1's owner
- [x] Every "Passed" comes from the saved Task 13 run
- [x] The header row repeats on each page
- **Verify:** compare row by row with the test run; check the PDF pages
- **Depends on:** 13

### [ ] Task 16: Survey format (blocked)
- [ ] Waiting for the panel to say which survey, and for a sample
- **Depends on:** open question 4

### [ ] Task 17: Bring the rest of the manuscript in line (M)
- [x] Unit Testing cases whose tests changed in Phases A–C are rewritten (`docs/manuscript/build/data/unit-cases.json`)
- [ ] The test run is recorded again after the code is committed, so the evidence names the right commit
- [x] Data dictionary, ERD, storyboards, List of Modules, Unit Testing, User Guide and limitations match the new system
- [x] Contents, table and figure numbers are updated, and the PDF is exported
- **Verify:** read the PDF page by page; compare the data dictionary with the migrations
- **Depends on:** 14, 15

### [ ] Task 18: Release to gradconnect.tech (S)
- [ ] Back up the database first, then deploy only after the team approves
- [ ] Run `php artisan app:match-all` once, so graduates who already have a résumé get matched
- [ ] Upload the school ID list before opening registration
- [ ] Try each panel remark on the live site with new accounts
- **Depends on:** 17

### Checkpoint D
- [ ] Every remark in `plan.md` has a page number or screen to show the panel
