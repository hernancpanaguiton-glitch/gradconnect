"""Builds GRADCONNECT-Panel-Remarks.docx from the team's reviewed manuscript.

Reads GRADCONNECT-For-Checking-Revised.docx (never changed) and applies the
panel's remarks: use case diagrams without a middle entity, the reason for
each actor, the Integration Testing table in the panel's format, and every
section the new features made out of date. An edit whose original text is not
found stops the run. Test results come only from data/tests/phpunit.xml.

Run:  python build/panel-remarks.py      then  build/export-pdf.ps1
"""
import copy
import io
import json
import os
import re
import sys
import xml.etree.ElementTree as ET

import docx
from docx.oxml.ns import qn
from docx.shared import Inches
from docx.table import Table
from docx.text.paragraph import Paragraph
from PIL import Image

sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SOURCE = os.path.join(ROOT, 'GRADCONNECT-For-Checking-Revised.docx')
TARGET = os.path.join(ROOT, 'GRADCONNECT-Panel-Remarks.docx')
FIG = os.path.join(ROOT, 'figures')
TEST_DATE = 'December 16, 2026'

doc = docx.Document(SOURCE)
# Held by index before anything moves; every later lookup goes through these.
B = list(doc.element.body)
P = lambda i: Paragraph(B[i], doc)
T = lambda i: Table(B[i], doc)
next_id = [9000]


# ---------------------------------------------------------------- helpers
def replace(par, old, new):
    """Replace text that may span runs; the new text takes the first run's look."""
    runs = [r for r in par.runs if r.text]
    joined = ''.join(r.text for r in runs)
    at = joined.find(old)
    if at < 0:
        raise SystemExit(f'not found: {old!r} in {joined[:90]!r}')
    end, pos, placed = at + len(old), 0, False
    for r in runs:
        start, stop = pos, pos + len(r.text)
        pos = stop
        if stop <= at or start >= end:
            continue
        head, tail = r.text[:max(0, at - start)], r.text[max(0, end - start):] if stop > end else ''
        r.text = head + ('' if placed else new) + tail
        placed = True


def after_label(par, text):
    """Keep a bold label such as "Brief Description:" and rewrite what follows."""
    joined = ''.join(r.text for r in par.runs)
    label = re.match(r'[^:.]{3,28}[:.]|Post-Condition', joined)
    if not label:
        raise SystemExit(f'no label in {joined[:60]!r}')
    old = joined[label.end():]
    rest = old.lstrip()
    replace(par, rest, text if len(rest) < len(old) else ' ' + text)


def set_par(p, text):
    """Plain text in the look of the paragraph's first run."""
    runs = p.findall(qn('w:r'))
    keep = runs[0]
    for r in runs[1:]:
        p.remove(r)
    for child in list(keep):
        if child.tag != qn('w:rPr'):
            keep.remove(child)
    t = keep.makeelement(qn('w:t'), {qn('xml:space'): 'preserve'})
    t.text = text
    keep.append(t)


def set_cell(cell, lines, size=None, line=None, center=False):
    tc = cell._tc if hasattr(cell, '_tc') else cell
    pars = tc.findall(qn('w:p'))
    template = copy.deepcopy(next(p for p in pars if p.findall(qn('w:r'))))
    for p in pars:
        tc.remove(p)
    for text in [lines] if isinstance(lines, str) else lines:
        p = copy.deepcopy(template)
        set_par(p, text)
        tc.append(p)
        if size or line or center:
            par = Paragraph(p, doc)
            if size:
                par.runs[0].font.size = docx.shared.Pt(size)
            if line:
                par.paragraph_format.line_spacing = line
                par.paragraph_format.space_before = par.paragraph_format.space_after = docx.shared.Pt(2)
            if center:
                par.alignment = 1


def insert_after(anchor, *elements):
    for e in elements:
        anchor.addnext(e)
        anchor = e
    return anchor


def clone_text(i, text):
    p = copy.deepcopy(B[i])
    set_par(p, text)
    return p


def set_row(tr, values):
    for tc, value in zip(tr.findall(qn('w:tc')), values):
        pars = tc.findall(qn('w:p'))
        for extra in pars[1:]:
            tc.remove(extra)
        p = pars[0]
        if not p.findall(qn('w:r')):
            r = p.makeelement(qn('w:r'), {})
            rpr = p.find(f'{qn("w:pPr")}/{qn("w:rPr")}')
            if rpr is not None:
                r.append(copy.deepcopy(rpr))
            p.append(r)
        set_par(p, value)


def add_rows(table_index, after, rows):
    """Add rows below the one whose given column reads `after`."""
    trs = B[table_index].findall(qn('w:tr'))
    text = lambda tr: [''.join(t.text or '' for t in tc.iter(qn('w:t'))).strip() for tc in tr.findall(qn('w:tc'))]
    hit = next((tr for tr in trs if after in text(tr)), None)
    if hit is None:
        raise SystemExit(f'table {table_index}: no row "{after}"')
    for values in rows:
        new = copy.deepcopy(hit)
        set_row(new, values)
        hit.addnext(new)
        hit = new


def caption(source, bookmark, title_index=None, title=None):
    """A copy of a table caption with its own bookmark, so the lists can point at it."""
    p = copy.deepcopy(B[source])
    next_id[0] += 1
    start = p.find(qn('w:bookmarkStart'))
    start.set(qn('w:id'), str(next_id[0]))
    start.set(qn('w:name'), bookmark)
    p.find(qn('w:bookmarkEnd')).set(qn('w:id'), str(next_id[0]))
    return [p, clone_text(title_index, title)]


def list_of_tables_row(after_bookmark, bookmark, title):
    for tr in B[193].findall(qn('w:tr')):
        if any(f'REF {after_bookmark} ' in (i.text or '') for i in tr.iter(qn('w:instrText'))):
            new = copy.deepcopy(tr)
            for i in new.iter(qn('w:instrText')):
                i.text = i.text.replace(after_bookmark, bookmark)
            set_par(new.findall(qn('w:tc'))[1].find(qn('w:p')), title)
            tr.addnext(new)
            return
    raise SystemExit(f'list of tables: no {after_bookmark}')


def picture(path, width, max_height):
    """A centred paragraph holding the image in line with the text."""
    w, h = Image.open(path).size
    height = width * h / w
    if height > max_height:
        width, height = max_height * w / h, max_height
    p = doc.add_paragraph()
    p.alignment = 1
    p.paragraph_format.keep_with_next = True
    p.paragraph_format.space_after = docx.shared.Pt(6)
    p.add_run().add_picture(path, width=Inches(width))
    return p._p


def drop_drawings(p):
    for r in p.findall(qn('w:r')):
        if any(x.tag.endswith(('}drawing', '}pict', '}AlternateContent')) for x in r.iter()):
            p.remove(r)


def swap_image(i, path):
    """Replace a picture in place, keeping its width and fixing its height."""
    blip = next(x for x in B[i].iter() if x.tag.endswith('}blip'))
    rid, _ = doc.part.get_or_add_image(path)
    blip.set(qn('r:embed'), rid)
    w, h = Image.open(path).size
    for ext in B[i].iter():
        if ext.tag.endswith(('}extent', '}ext')) and ext.get('cx'):
            ext.set('cy', str(int(int(ext.get('cx')) * h / w)))


def remove(i):
    B[i].getparent().remove(B[i])


# ---------------------------------------------------------------- recorded test run
def recorded():
    out = {}
    for case in ET.parse(os.path.join(HERE, 'data', 'tests', 'phpunit.xml')).iter('testcase'):
        ok = not any(case.find(k) is not None for k in ('failure', 'error', 'skipped'))
        out[f"{case.get('classname')}::{case.get('name')}"] = ok
    return out


RUN = recorded()


def outcome(ref):
    if ref not in RUN:
        raise SystemExit(f'no recorded run of {ref}')
    return ('Performed as expected', 'Passed') if RUN[ref] else ('Did not perform as expected', 'Failed')


# ---------------------------------------------------------------- 1. scope, limitations
P(280).runs[-1].text += (
    ' Account verification compares a photo of the ID with the list of ID numbers supplied by the university, so it is only as '
    'current as that list, and it cannot detect a forged card that carries the real details of a listed person. Business permits '
    'are checked only against the company name and permit number the employer enters, because no official list of permits is '
    'available to the system. The AI services used are also subject to usage limits: when they are reached, match scores appear '
    'later and accounts wait for the Admin.')

# ---------------------------------------------------------------- 2. actors and use cases (Figures 20-30)
replace(P(610), 'establishedâ- ', 'established:') if 'establishedâ- ' in P(610).text else None
for r in P(610).runs:
    r.text = re.sub(r'established[^a-zA-Z.]{1,6}for instance', 'established: for instance', r.text)

ACTORS = [
    ('Actor', 'Main work in GradConnect', 'Why it is a separate actor'),
    ('Graduate Student', 'Builds a profile and resume, takes the career readiness assessment, files concerns, and applies for internships and jobs.',
     'Is still enrolled, so it alone uses the readiness assessment, guidance resources and student concerns.'),
    ('Alumni', 'Updates jobs and achievements, answers tracer surveys, joins the Alumni Community, and applies for jobs.',
     'Is the source of the employment data that the tracer study and the reports depend on.'),
    ('Industry Partner', 'Posts jobs, reviews applicants and recommended talents, and rates the competencies of those hired.',
     'Comes from outside the university and must see only its own postings and the graduates relevant to them.'),
    ('Alumni Affairs Office', 'Runs tracer surveys, announcements, learning resources, and the skill list.',
     'Owns the tracer study and the alumni records.'),
    ('Student Affairs Office', 'Manages scholarships, clearance, student events, and student concerns.',
     'Handles welfare records of enrolled students, which the Alumni Affairs Office has no reason to open.'),
    ('Department Head', 'Reviews employment, survey response, and skill gaps of the programs in one college.',
     'Is limited to a single college and uses the figures to review its curriculum.'),
    ('Admin', 'Manages accounts, the school ID list, roles, settings, audit logs, and backups.',
     'Is the only actor that can change what the others may do.'),
]
intro = clone_text(892, (
    'The seven actors are kept separate because each one does work, or may see records, that no other actor should. The table '
    'below gives the reason for each. Faculty members are not an actor: they have no task of their own in the system, so only '
    'the dean or head of a college registers, as Department Head. The registration page labels this role "Dean / Department Head".'))
actor_table = copy.deepcopy(B[949])
trs = actor_table.findall(qn('w:tr'))
for tr in trs[2:]:
    actor_table.remove(tr)
widths = [1800, 3500, 3340]
grid = actor_table.find(qn('w:tblGrid'))
for g in list(grid)[3:]:
    grid.remove(g)
for g, w in zip(grid, widths):
    g.set(qn('w:w'), str(w))
for tr in trs[:2]:
    cells = tr.findall(qn('w:tc'))
    tr.remove(cells[3])
    for tc, w in zip(cells[:3], widths):
        tc.find(f'{qn("w:tcPr")}/{qn("w:tcW")}').set(qn('w:w'), str(w))
set_row(trs[0], ACTORS[0])
body = trs[1]
for values in ACTORS[1:]:
    row = copy.deepcopy(body)
    set_row(row, values)
    actor_table.append(row)
actor_table.remove(body)
actor_caption = caption(1065, '_TblActors', 1066, 'ACTORS OF THE SYSTEM')
for p in actor_caption:
    Paragraph(p, doc).alignment = 1
    Paragraph(p, doc).paragraph_format.left_indent = Inches(0)
spacer = copy.deepcopy(B[613])
for r in spacer.findall(qn('w:r')):
    spacer.remove(r)
insert_after(B[610], intro, *actor_caption, actor_table, spacer)
list_of_tables_row('_Tbl004', '_TblActors', 'ACTORS OF THE SYSTEM')

# caption paragraph of each figure, the paragraph that held its picture, and leftovers to clear
for fig, (cap, holder, junk) in {
    20: (612, 612, [611, 613, 614, 615]), 21: (616, 616, []), 22: (627, 626, [624, 625]), 23: (639, 638, [637]), 24: (649, 649, []),
    25: (659, 659, []), 26: (668, 668, []), 27: (676, 676, []), 28: (685, 684, []), 29: (694, 694, []), 30: (703, 703, []),
}.items():
    drop_drawings(B[cap])
    B[cap].addprevious(picture(os.path.join(FIG, 'panel', f'fig{fig}.png'), 6.0, 4.9))
    pf = P(cap).paragraph_format
    P(cap).alignment, pf.left_indent, pf.first_line_indent = 1, Inches(0), Inches(0)
    if holder != cap:
        remove(holder)
    for j in junk:
        remove(j)

ALL_ACTORS = 'Graduate Student, Alumni, Industry Partner, Alumni Affairs Office, Student Affairs Office, Department Head, Admin'
replace(P(620), 'checks the email verification and account approval status', 'checks that the email address is confirmed and the account is active')
after_label(P(621), 'The user must have an active account with a confirmed email address.')
set_cell(T(623).rows[1].cells[1], [
    '1.1 Display the login form', '2.1 Receive the submitted credentials.', '3.1 Validate the submitted credentials.',
    '3.2 Check the email confirmation and account status.', '3.3 Redirect the user to the appropriate role-based dashboard.', '4.1 Initiate the password reset process.'])

after_label(P(630), ALL_ACTORS)
after_label(P(631), 'Mail Service, AI Service')
after_label(P(632), (
    'The user chooses a role, enters the details it requires, and uploads a photo of a school ID, or of a business permit for an industry '
    'partner. The AI Service reads the photo, and the system compares the number and name with what the user entered and, for school IDs, '
    "with the university's official ID list, which also states the role each person may register for. An account that matches is activated "
    'without an administrator. The user can try again up to three times before the account is passed to the Admin, and every new Admin '
    'account also needs the approval of an existing Admin.'))
after_label(P(633), (
    'The user must have a valid email address that no other account uses, and a school ID or a business permit. The Admin must have uploaded '
    'the official ID list for accounts to be verified automatically.'))
after_label(P(634), 'The account is active once the document is verified and the email address is confirmed, and the photo of the document is deleted.')
set_cell(T(636).rows[1].cells[0], [
    '1. Open the registration page.', '2. Select a role and enter the required details.', '3. Upload a photo of the school ID or business permit.',
    '4. Agree to the Privacy Policy and submit the form.', '5. Confirm the email address.', '6. Upload a clearer photo, if the document is not verified.',
    '7. Admin approves or rejects an account that is waiting.'])
set_cell(T(636).rows[1].cells[1], [
    '1.1 Display the registration form.', '2.1 Display the fields required for the selected role.', '3.1 Check that the file is a photo of the allowed size.',
    '4.1 Create the account as pending and send the confirmation email through the Mail Service.', '4.2 Read the document through the AI Service.',
    '4.3 Compare it with the details entered and the official ID list, then activate the account.', '5.1 Mark the email address as confirmed.',
    '6.1 Repeat the check, up to three times, then notify the Admin.', '7.1 Update the account, delete the photo, and notify the user.'])

replace(P(644), 'The system extracts resume information and generates resume embeddings through the AI Service.', (
    'The system extracts the resume information, generates its embedding, and matches it to open jobs automatically. Through the AI Service it '
    'also finds the jobs and achievements listed in the resume, which are added to the career timeline only after the user confirms them.'))
set_cell(T(647).rows[1].cells[0], [
    '1. Open the Resume page.', '2. Upload a resume in PDF, Word, or text format.', '3. Confirm the jobs and achievements found.', '4. Select a primary resume.',
    '5. Select a resume to delete.', '6. Build a resume.', '7. View resume analysis.'])
set_cell(T(647).rows[1].cells[1], [
    '1.1 Display the resume management interface.', '2.1 Validate and store the uploaded resume.', '2.2 Extract the resume information.',
    '2.3 Generate the resume embedding and match it to open jobs.', '2.4 Find the jobs and achievements in the resume through the AI Service.',
    '3.1 Save only the entries the user kept.', '4.1 Update the primary resume in the database and match it again.', '5.1 Remove the selected resume.',
    '6.1 Display the resume builder and save the provided information.', '7.1 Display the resume analysis results.'])

replace(P(664), 'approve pending accounts, and delete user accounts', (
    'upload the official school ID list, approve or reject accounts that could not be verified automatically, and delete user accounts'))
set_cell(T(667).rows[1].cells[0], [
    '1. Upload the official school ID list.', '2. Open the User Management page and search for an account.', '3. Edit the user status or assigned role.',
    '4. Open an account that needs review.', '5. Approve or reject the account.', '6. Delete a user account.'])
set_cell(T(667).rows[1].cells[1], [
    '1.1 Validate the list and report the rows added, updated, and rejected.', '2.1 Display the matching user accounts.',
    '3.1 Validate and save the updated account information.', '3.2 Record the activity in the audit log.', '4.1 Display the uploaded document and the reason for the review.',
    '5.1 Update the account status and delete the photo.', '5.2 Send an approval notification through the Mail Service.', '6.1 Delete the account and update the list.'])

after_label(P(671), ALL_ACTORS)
replace(P(672), 'employment records, and professional skills', 'employment records, achievements, and professional skills')
set_cell(T(675).rows[1].cells[0], [
    '1. Open the Profile or Account Settings page.', '2. Update account details.', '3. Update notification preferences.', '4. Select the Export User Data option.',
    '5. Open the Graduate Profile page.', '6. Add education records.', '7. Add employment records.', '8. Add achievements on the Career Progression page.',
    '9. Add professional skills.', '10. Save the updated graduate profile.'])
set_cell(T(675).rows[1].cells[1], [
    '1.1 Display the existing account information.', '2.1 Validate and save the updated information.', '3.1 Store the selected notification preferences.',
    '4.1 Prepare the user data for download.', '5.1 Display the existing graduate profile information.', '6.1 Validate and store the education records.',
    '7.1 Validate and store the employment records.', '8.1 Validate and store the achievements.', '9.1 Save the skills in the graduate profile.',
    '10.1 Update the graduate profile in the database.'])
replace(P(680), 'Users can view relevant information, statistical summaries, dashboard analytics, and notifications.', (
    'Users can view relevant information, statistical summaries, dashboard analytics, and notifications. Graduate students and alumni see the jobs '
    'recommended to them, industry partners see the talents recommended for their jobs, and department heads see the employment, survey response, '
    'and skills of their own college.'))
replace(P(690), 'Industry partners can also initiate the calculation of job match scores to identify suitable candidates for their available job vacancies.', (
    'Matching starts by itself when a resume is uploaded or a job is published. Industry partners see the talents that best fit their open jobs '
    'and can also refresh the scores of a posting.'))
after_label(P(697), 'Graduate Student, Alumni') if P(697).text.strip() != 'Triggering Actor: Graduate Student, Alumni' else None
cells = T(693).rows[1].cells
set_cell(cells[0], ['1. Open the Recommendations page or the dashboard.', '2. View recommended job opportunities.', '3. Rate a job match.',
                    '4. Select a job opportunity and submit an application.', '5. Industry Partner views the recommended talents.'])
set_cell(cells[1], ["1.1 Retrieve the user's matches with open job postings.", '2.1 Compare resume information with job requirements using Cosine Similarity.',
                    '2.2 Score how well the graduate fits each job using the AI Service.', '2.3 Display recommended jobs and compatibility scores.',
                    '3.1 Record and store the submitted match feedback.', '4.1 Process and store the job application.',
                    '5.1 Display the graduates who best fit the open jobs, with their scores.'])
replace(P(698), 'Graduate students and alumni can complete career readiness assessments and access recommendations', (
    'They can also choose any open job and see, skill by skill, what they already have and what they still need to learn. Graduate students can '
    'complete career readiness assessments, and both can access recommendations'))
cells = T(702).rows[1].cells
set_cell(cells[0], ['1. Open the Career Readiness Assessment page.', '2. Complete and submit the career readiness assessment.', '3. Open the Skill Gap Analysis page.',
                    '4. Choose a job as a goal.', '5. View recommended learning resources.'])
set_cell(cells[1], ['1.1 Display the available assessment.', '2.1 Process and store the submitted assessment responses.',
                    "3.1 Retrieve the user's skills and the skills required by the matched jobs.", '3.2 Display the skills the user has and the skills that are missing.',
                    "4.1 Compare the user's skills with each skill the chosen job lists.", '5.1 Display relevant training programs, seminars, certifications, and learning materials.'])

# ---------------------------------------------------------------- 3. storyboards
def split_storyboard(i, image, width, max_height):
    """Description, picture and caption shared one paragraph; give each its own."""
    p = B[i]
    cap = copy.deepcopy(p)
    runs = Paragraph(p, doc).runs
    first = next(k for k, r in enumerate(runs) if 'Figure ' in r.text)
    children = [c for c in p if c.tag != qn('w:pPr')]
    cut = children.index(runs[first]._r)
    for c in children[cut:]:
        p.remove(c)
    mirrored = [c for c in cap if c.tag != qn('w:pPr')]
    for c in mirrored[:cut]:
        cap.remove(c)
    drop_drawings(p)
    for r in Paragraph(p, doc).runs:
        if not r.text.strip('\t '):
            p.remove(r._r)
    head = Paragraph(cap, doc).runs[0]
    head.text = 'Figure '
    Paragraph(cap, doc).alignment = 1
    insert_after(p, picture(image, width, max_height), cap)


split_storyboard(762, os.path.join(FIG, 'storyboard-registration.png'), 6.0, 5.4)
split_storyboard(774, os.path.join(FIG, 'storyboard-student-dashboard.png'), 6.0, 5.0)
swap_image(817, os.path.join(FIG, 'storyboard-partner-dashboard.png'))
swap_image(856, os.path.join(FIG, 'storyboard-department-head-dashboard.png'))
swap_image(870, os.path.join(FIG, 'storyboard-admin-dashboard.png'))

add_rows(763, 'User Role', [
    ('Program', 'Dropdown', 'Yes (graduates)', 'INTEGER', 'N/A'), ('Graduation Year', 'Textbox', 'Yes (graduates)', 'SMALLINT', '4'),
    ('Company Name', 'Textbox', 'Yes (employers)', 'VARCHAR', '255'), ('School ID or Permit Number', 'Textbox', 'Yes', 'VARCHAR', '50'),
    ('Photo of ID or Permit', 'File Upload', 'Yes', 'JPG or PNG', '5 MB'), ('Privacy Consent', 'Checkbox', 'Yes', 'BOOLEAN', 'N/A')])
replace(P(767), '3.2. The system uses the assigned role', (
    '3.2. Graduates enter their program and graduation year, and industry partners enter their company name.\n'
    '3.3. The user enters a school ID number, or a business permit number, and uploads a photo of the document.\n3.4. The system uses the assigned role'))
replace(P(768), '4.3. If the information meets the registration requirements, the system creates a new user account.', (
    '4.3. If the information meets the registration requirements, the system creates the account as pending and reads the photo through the AI service.\n'
    '4.4. The system activates the account when the document matches the information entered and, for school IDs, the official ID list.\n'
    '4.5. If the document is not verified, the user can correct the details and upload another photo up to three times, after which the Admin decides.'))
replace(P(769), 'After successful registration, the system redirects the user to the Log-in Page.', (
    'After the form is submitted, the system shows the progress of the verification and opens the dashboard once the account is active.'))
replace(P(770), "subject to the system's account verification and access requirements", 'once the email address is confirmed')
add_rows(775, 'Notifications', [('Jobs Recommended to You', 'Information Card', 'No', 'N/A', 'N/A')])
P(780).runs[-1].text += '\n1.3. The dashboard lists the five open jobs that best fit the student, with the score of each.'
add_rows(818, 'View Applicants', [('Recommended Talents', 'Information Card', 'No', 'N/A', 'N/A')])
P(819).runs[-1].text += "\n1.3. The dashboard lists the graduates who best fit the partner's open jobs, with the job and score of each."
add_rows(857, 'Skill Gap Reports', [
    ('Employment Figures', 'Cards', 'No', 'N/A', 'N/A'), ('Survey Response Rate', 'Card', 'No', 'N/A', 'N/A'), ('Skills by Program', 'Table', 'No', 'N/A', 'N/A')])
P(859).runs[-1].text += (
    '\n1.3. The dashboard shows the number of graduates who are employed and unemployed, the employment rate of each program, the survey response rate, '
    'and the most common skills and skill gaps of each program.\n1.4. Every figure covers only the college the department head belongs to.')
add_rows(871, 'User Management', [('School ID List', 'Menu', 'No', 'N/A', 'N/A')])
replace(P(873), 'The administrator can access User Management, System Reports, and System Settings.', (
    'The administrator can access User Management, the School ID List, System Reports, and System Settings.'))
P(874).runs[-1].text += '\n2.3. An account that could not be verified automatically is marked "Needs review"; the admin opens it, views the document, and approves or rejects it.'

# ---------------------------------------------------------------- 4. database design and data dictionary
replace(P(879), 'The Data Dictionary that follows describes each of these fourteen tables column by column.', (
    'Three supporting tables complete the design: school_id_records holds the official ID list, id_verifications belongs to a user and records how the '
    'account was verified, and achievements belongs to a graduate profile. The Data Dictionary that follows describes all seventeen tables column by column.'))
replace(P(891), 'It covers the fourteen key tables shown in the Database Design (Figure 43) and the Entity-Relationship Diagram (Figure 44),', (
    'It covers the fourteen key tables shown in the Database Design (Figure 43) and the Entity-Relationship Diagram (Figure 44), and the three tables that '
    'support account verification and career progression,'))
add_rows(933, 'source', [
    ('career_status', '—', 'character varying(255)', 'Progress of finding jobs and achievements in the résumé: reading, ready, none, failed, or done.'),
    ('career_suggestions', '—', 'json', 'Jobs and achievements found in the résumé, waiting for the graduate to confirm them.')])
add_rows(945, 'updated_at', [('department_id', 'FK → departments.id', 'bigint', 'College the survey is limited to; empty means all colleges.')])
for row in T(949).rows:
    if row.cells[0].text == 'status':
        set_cell(row.cells[3], 'Account state: active, pending verification, or suspended.')
    if row.cells[0].text == 'id_number':
        set_cell(row.cells[3], 'School-issued ID number, stored once the ID is verified; unique when given.')

STAMPS = [('created_at', '—', 'timestamp without time zone', 'Date and time the record was created.'),
          ('updated_at', '—', 'timestamp without time zone', 'Date and time the record was last changed.')]
VAR, BIG = 'character varying(255)', 'bigint'
NEW_TABLES = [
    ('_TblAchievements', 'ACHIEVEMENTS', [
        ('id', 'PK', BIG, 'Unique identifier of the achievement record.'),
        ('graduate_profile_id', 'FK → graduate_profiles.id, NOT NULL', BIG, 'Graduate who earned the achievement.'),
        ('title', 'NOT NULL', VAR, 'Name of the award, honor, or certification.'),
        ('issuer', '—', VAR, 'Organization that gave it.'),
        ('date_awarded', '—', 'date', 'Date it was given.'), *STAMPS],
     'The Achievements table stores the awards, honors, and certifications that appear with jobs on a graduate\'s career timeline. They are entered by the '
     'graduate or found in an uploaded résumé and confirmed by the graduate.'),
    ('_TblIdVerifications', 'ID VERIFICATIONS', [
        ('id', 'PK', BIG, 'Unique identifier of the verification record.'),
        ('user_id', 'FK → users.id, UNIQUE, NOT NULL', BIG, 'Account being verified; each account has at most one record.'),
        ('status', 'NOT NULL', VAR, 'Progress: checking, failed, review, verified, or rejected.'),
        ('reason', '—', VAR, 'Why the check failed or needs the Admin.'),
        ('claimed_number', 'NOT NULL', VAR, 'ID or permit number the applicant entered.'),
        ('company_name', '—', VAR, 'Company name entered by an industry partner.'),
        ('photo_path', '—', VAR, 'Storage location of the photo; empty once it is deleted.'),
        ('attempts', 'NOT NULL', 'smallint', 'Number of failed checks, up to three.'), *STAMPS],
     'The ID Verifications table records how each new account was verified. The photo is kept only until a decision is made, and for 30 days at most.'),
    ('_TblSchoolIds', 'SCHOOL ID RECORDS', [
        ('id', 'PK', BIG, 'Unique identifier of the list entry.'),
        ('id_number', 'UNIQUE, NOT NULL', VAR, 'School-issued ID number.'),
        ('last_name', 'NOT NULL', VAR, 'Last name on the official list.'),
        ('first_name', 'NOT NULL', VAR, 'First name on the official list.'),
        ('role', 'NOT NULL', VAR, 'The only role this person may register for.'),
        ('department_id', 'FK → departments.id', BIG, 'College of the person; required for a Department Head.'), *STAMPS],
     'The School ID Records table holds the official list uploaded by the Admin. Registration is checked against it, because an ID card shows a category such '
     'as "College Faculty" but not the position of its holder.'),
]
anchor, previous = B[950], '_Tbl048'
for bookmark, name, rows, text in NEW_TABLES:
    table = copy.deepcopy(B[949])
    trs = table.findall(qn('w:tr'))
    for tr in trs[2:]:
        table.remove(tr)
    for values in rows:
        row = copy.deepcopy(trs[1])
        set_row(row, values)
        table.append(row)
    table.remove(trs[1])
    title = f'DATA DICTIONARY OF {name} TABLE'
    heads = caption(1065, bookmark, 1066, title)
    for p in heads:
        Paragraph(p, doc).alignment = 1
        Paragraph(p, doc).paragraph_format.left_indent = Inches(0)
    anchor = insert_after(anchor, *heads, table, clone_text(950, text))
    list_of_tables_row(previous, bookmark, title)
    previous = bookmark

# ---------------------------------------------------------------- 5. network, specification, requirements
replace(P(961), 'and Gemini takes over if Groq does not respond.', (
    'and Gemini takes over if Groq does not respond. The same two services read the photo of an ID or permit during registration and find the jobs and '
    'achievements in an uploaded résumé.'))
replace(P(992), 'Groq (match scoring, primary)', 'Groq (match scoring, ID reading, and résumé reading; primary)')
replace(P(993), 'Gemini (match scoring, fallback)', 'Gemini (the same tasks; fallback)')
replace(P(1014), 'The system allows authorized users to register, log in,', 'The system allows users to register with a verified school ID or business permit, log in,')
replace(P(1021), 'career progression, and industry placement', 'career progression, achievements, and industry placement')

# ---------------------------------------------------------------- 6. list of modules (Table of 37 modules)
Y, N = '✔', ''
GRADS, ONLY_ADMIN, EVERYONE = (Y, Y, N, N, N, N, N), (N, N, N, N, N, N, Y), (Y,) * 7


def add_units(proponent, module, units):
    """Append units to a module, before its "No. of Points" row, continuing its numbering."""
    inside, last, count = False, None, 0
    for tr in B[1067].findall(qn('w:tr')):
        values = [''.join(t.text or '' for t in tc.iter(qn('w:t'))).strip() for tc in tr.findall(qn('w:tc'))]
        if values[0] and values[1]:
            inside = values[1] == module
        elif inside and values[1].startswith('No. of Points'):
            for name, marks in units:
                count += 1
                new = copy.deepcopy(last)
                set_row(new, ['', f'{count}. {name}', *marks])
                last.addnext(new)
                last = new
            return
        elif inside:
            last, count = tr, count + 1
    raise SystemExit(f'module not found: {module}')


add_units(None, 'Registration Process', [('ID verification: View status', EVERYONE), ('ID verification: Try again', EVERYONE)])
add_units(None, 'User Management', [('View uploaded ID or permit', ONLY_ADMIN), ('Reject application', ONLY_ADMIN), ('School ID list: View', ONLY_ADMIN),
                                    ('School ID list: Upload', ONLY_ADMIN), ('School ID list: Remove entry', ONLY_ADMIN)])
add_units(None, 'Resume Management', [('Résumé: Find jobs and achievements', GRADS), ('Résumé: Confirm what was found', GRADS)])
add_units(None, 'Employment History', [('Achievement: Create', GRADS), ('Achievement: Update', GRADS), ('Achievement: Delete', GRADS)])
# Graduates answer surveys; the application refuses anyone who manages them, the Admin included.
for tr in B[1067].findall(qn('w:tr')):
    values = [''.join(t.text or '' for t in tc.iter(qn('w:t'))).strip() for tc in tr.findall(qn('w:tc'))]
    if re.match(r'\d+\. Survey response: ', values[1]):
        set_row(tr, ['', values[1], *GRADS])

# ---------------------------------------------------------------- 7. unit testing (three registration cases)
unit = {c['id']: c for c in json.load(open(os.path.join(HERE, 'data', 'unit-cases.json'), encoding='utf-8'))}
old_text = {}
for row in T(1082).rows:
    case = row.cells[3].text.strip()
    if case in ('U6', 'U7', 'U8'):
        old_text[case] = row.cells[4].text.strip()
        result, remark = outcome(unit[case]['testRef'])
        for k, value in ((2, TEST_DATE), (4, unit[case]['description']), (5, unit[case]['expected']), (6, result), (7, remark)):
            set_cell(row.cells[k], value)
for case, start in (('U6', 1645), ('U7', 1654), ('U8', 1663)):
    if f'Test Case ID: {case}' not in P(start + 1).text:
        raise SystemExit(f'appendix D: {case} is not at {start}')
    replace(P(start + 1), 'November 25, 2026', TEST_DATE)
    if unit[case]['description'] != old_text[case]:
        replace(P(start + 2), old_text[case], unit[case]['description'])
        for cap in (start + 6, start + 8):
            replace(P(cap), old_text[case], unit[case]['description'])
        for tr in B[210].findall(qn('w:tr')):
            par = Paragraph(tr.findall(qn('w:tc'))[1].find(qn('w:p')), doc)
            if par.text.startswith(old_text[case] + ' —'):
                replace(par, old_text[case], unit[case]['description'])
    expected = P(start + 3).text.split(': ', 1)[1]
    if expected != unit[case]['expected']:
        replace(P(start + 3), expected, unit[case]['expected'])
    swap_image(start + 5, os.path.join(FIG, 'unit', f'{case}-test.jpg'))
    swap_image(start + 7, os.path.join(FIG, 'unit', f'{case}-result.jpg'))

# ---------------------------------------------------------------- 8. integration testing table
proponents, current = {}, None
for row in T(1067).rows[1:]:
    who, module = row.cells[0].text.strip(), row.cells[1].text.strip()
    if who:
        proponents[module] = who
cases = json.load(open(os.path.join(HERE, 'data', 'integration-cases.json'), encoding='utf-8'))
HEAD = ['Proponent', 'Test Case ID', 'Module 1', 'Integration Process', 'Module 2', 'Pre-condition', 'Expected Result', 'Result', 'Remarks']
WIDTH = [1200, 940, 1400, 1860, 1320, 1480, 1850, 1200, 950]
table = B[1087]
rows = table.findall(qn('w:tr'))
head, sample = rows[0], rows[1]
for tr in (head, sample):
    for _ in range(2):
        tr.append(copy.deepcopy(tr.findall(qn('w:tc'))[-1]))
for tr in rows[1:]:
    table.remove(tr)
grid = table.find(qn('w:tblGrid'))
for g in list(grid):
    grid.remove(g)
for w in WIDTH:
    grid.append(grid.makeelement(qn('w:gridCol'), {qn('w:w'): str(w)}))
layout = table.find(qn('w:tblPr')).makeelement(qn('w:tblLayout'), {qn('w:type'): 'fixed'})
table.find(f'{qn("w:tblPr")}/{qn("w:tblBorders")}').addnext(layout)


def fill(tr, values):
    for tc, value, w in zip(tr.findall(qn('w:tc')), values, WIDTH):
        tc.find(f'{qn("w:tcPr")}/{qn("w:tcW")}').set(qn('w:w'), str(w))
        Table(table, doc)
        set_cell(tc, value, size=9, line=1.0, center=True)
        pr = tc.find(qn('w:tcPr'))
        pr.append(pr.makeelement(qn('w:vAlign'), {qn('w:val'): 'center'}))
    return tr


fill(head, HEAD)
for c in cases:
    result, remark = outcome(c['testRef'])
    tr = fill(copy.deepcopy(sample), [proponents[c['module1']], c['id'], c['module1'], c['process'], c['module2'], c['precondition'], c['expected'], result, remark])
    trpr = tr.find(qn('w:trPr'))
    if trpr is None:
        trpr = tr.makeelement(qn('w:trPr'), {})
        tr.insert(0, trpr)
    trpr.append(trpr.makeelement(qn('w:cantSplit'), {}))
    table.append(tr)
P(1084).runs[-1].text += (
    f' Each case starts in one module and checks its effect in another. All {len(cases)} cases were run together with the full automated test suite on {TEST_DATE}; the result '
    'and remark of every case come from that run. The AI services were replaced with prepared answers so that each run gives the same result.')

# ---------------------------------------------------------------- 9. user guide
guide = copy.deepcopy(B[1183])
runs = [r for r in Paragraph(guide, doc).runs if r.text]
runs[0].text = 'Creating an account.'
runs[1].text = (
    ' On the sign-in page, click Register and choose a role; a line under it explains who the role is for. Enter the details asked for, the number on the '
    'school ID, and a clear photo of the front of the card. An industry partner enters the company name and permit number and uploads the business permit. '
    'The account opens by itself once the document is verified, usually within a minute. If it is not, the page explains what to correct, and the photo can be '
    'uploaded again up to three times before an administrator decides. Every user also confirms the email address through the link sent to it.')
for r in runs[2:]:
    r.text = ''
B[1134].addnext(guide)

P(1144).runs[-1].text += (
    ' After an upload, Career Progression shows the jobs and achievements found in the résumé; check each one, correct it if needed, untick what does not belong, '
    'and click Add.')
replace(P(1148), 'Recommendations lists jobs matched to the student\'s résumé, best match first.', (
    'The dashboard shows the five jobs that best fit the student, and Recommendations lists all of them, best match first. Matching starts by itself after a '
    'résumé is uploaded.'))
replace(P(1148), 'and suggests learning resources. Career Progression shows the student\'s employment history over time.', (
    'and suggests learning resources; choosing a job under "Skill map for a job you want" shows which of its skills the student has and which to learn. Career '
    'Progression shows jobs and achievements on one timeline, with the total experience and the time from graduation to the first job.'))
replace(P(1157), 'and is matched against graduates\' résumés', 'and is matched against graduates\' résumés, and the best candidates appear under Recommended talents on the dashboard')
replace(P(1167), 'choose who it is for and when it opens and closes', 'choose the role and college it is for and when it opens and closes')
replace(P(1173), 'Announcements publishes news to a chosen group of users.', 'Announcements publishes news to a chosen group of users, and both announcements and events can be limited to one college.')
replace(P(1175), 'The dashboard shows the number of graduates, the employment rate and placement by program.', (
    'The dashboard shows how many graduates are employed and unemployed, the employment rate in total and by program, how many work in a job related to their '
    'degree, the survey response rate, and the most common skills and skill gaps of each program.'))
after_label(P(1183), (
    'Most accounts are verified and activated automatically. Open School ID List to upload the official list as a CSV file with the columns id_number, last_name, '
    'first_name, role, and college_code; uploading it again updates the people already listed. An account that could not be verified, and every new Admin account, '
    'is marked "Needs review" in User Management. Open it, compare the document with the details entered, and click Approve or Reject; the user is notified when the '
    'account is approved. User Management is also used to change a user\'s roles or suspend an account.'))
swap_image(1176, os.path.join(FIG, 'storyboard-department-head-dashboard.png'))
swap_image(1168, os.path.join(FIG, 'guide-survey-builder.png'))
swap_image(1184, os.path.join(FIG, 'guide-user-management.png'))

# ---------------------------------------------------------------- 10. recommendations
for text in (
    'Agree with the university registrar and the human resources office on who supplies the official ID list and how often, so that new students and staff can be '
    'verified without waiting for the Admin. (Admin/SchoolIdController)',
    'Move the AI services to a paid plan before the system is opened to the whole university, since the free plans limit how many ID photos and matches can be '
    'processed each minute. (config/services.php)'):
    B[1290].addnext(clone_text(1281, text))

# ---------------------------------------------------------------- 11. layout
# A USER / SYSTEM heading must not be left alone at the foot of a page.
for i in (623, 636, 647, 657, 667, 675, 683, 693, 702, 713):
    for cell in T(i).rows[0].cells:
        for par in cell.paragraphs:
            par.paragraph_format.keep_with_next = True

doc.save(TARGET)
print('saved', os.path.basename(TARGET), '-', len(cases), 'integration cases')
