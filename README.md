# Reveforge Internship Portal (MERN)

One-day internship program held at the Reveforge office. Students from many colleges are imported from CSV and selectively called for a specific day. Each student attends **only once** (students are added to a day only after they confirm; students who were absent can be added again on a later day) and is evaluated on Aptitude & Logical, Group Discussion and HR Interview.

## Run locally

Requirements: Node 20+ and MongoDB running on `mongodb://127.0.0.1:27017`.

```bash
# API (http://localhost:5000)
cd server
npm install
cp .env.example .env      # then set JWT_SECRET and the admin login
npm run seed              # creates the first admin from .env
npm run dev

# Web app (http://localhost:5173)
cd client
npm install
npm run dev
```

Import a CSV or .xlsx from the command line (optional): `npm run import:csv -- path/to/file.csv` (in `server/`).

## Student file format (Excel .xlsx or CSV)

Required columns: **Name, Phone, College, Course**.
Optional: Email, Branch/Department, Year, Year of passing, Interested in, Place.
Header names are matched flexibly (e.g. `Mobile`, `Phone No`, `Branch`, `Dept`), and other columns are ignored.

- Students are matched by **phone number** (unique across all colleges).
- Re-importing updates profile fields only. It never changes a student's internship status.
- Values are cleaned: `3rd year` becomes 3, `BSC CS` becomes Computer Science, names are title-cased, invalid emails are dropped with a warning.

## Status

- [x] Phase 1–2: auth (admin/evaluator), colleges, students, CSV import with preview, search & filters, dashboard
- [x] Phase 3: internship days, selecting & assigning confirmed students (filters, random pick, per-college cap, seat limit), attendance (admin or the day's evaluators), participant CSV export
- [x] Assign students to an internship day from an Excel/CSV list (matched by phone, preview first, can add new students)
- [x] Phase 4: marks entry grid (aptitude / GD / HR) with automatic total and percentage (assessment only, no pass/fail or grade); evaluator accounts assigned per day; change password
- [x] Phase 5–6: Reports page (search by student details + internship + marks), PDF student scorecard, PDF/Excel result sheet per internship day, PDF/Excel export of any search
