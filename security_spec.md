# Security Specification — Survei Kepuasan Orang Tua UPT SD Negeri 029 Bentenna 2026

## 1. Data Invariants
1. **Public Survey Submission (Write-Only for Parents)**: Parents/guardians must be able to submit `survey_responses/{responseId}` without authenticating, because respondent identity is explicitly optional ("Identitas responden tidak wajib dicantumkan"). However, public callers CANNOT `get`, `list`, `update`, or `delete` any `survey_responses` document.
2. **Strict Schema & Score Integrity**: Every `survey_responses` document must contain exact allowed keys, valid enum values for `studentClass` (`Kelas 1`–`Kelas 6`), `relationship` (`Ayah`, `Ibu`, `Wali murid`), `overallSatisfaction`, `wouldRecommend`, all 25 integer Likert scores (`q1`–`q25` in range 1..5), `totalScore` matching the exact sum of `q1..q25`, `maxScore == 125`, bounded string lengths on `respondentName` (<= 120) and `openQuestions` (<= 2000 per field), and `createdAt == request.time`.
3. **Admin-Only Analytics & PII Protection**: Only verified school admin accounts (`request.auth.token.email_verified == true` and either bootstrapped `uptsdnegeribentenna@gmail.com` or an entry in `/admins/{uid}`) may `get`, `list`, or `delete` `survey_responses`, and manage `follow_up_plans`.
4. **Immutable Survey Records**: `survey_responses` cannot be updated after creation (`allow update: if false`).
5. **Path Hardening**: All document IDs (`responseId`, `planId`, `adminId`) must satisfy `isValidId()` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated List Scrape**: Anonymous user attempts `list` on `/survey_responses` -> `PERMISSION_DENIED`.
2. **Unauthenticated Single Get**: Anonymous user attempts `get` on `/survey_responses/resp-1` -> `PERMISSION_DENIED`.
3. **Authenticated Non-Admin Read**: Signed-in non-admin parent attempts `list` on `/survey_responses` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection on Survey**: Public caller submits `/survey_responses/resp-1` with extra ghost field `isAdminApproved: true` -> `PERMISSION_DENIED`.
5. **Score Range Poisoning**: Public caller submits `scores.q1 = 99` or `scores.q1 = 0` -> `PERMISSION_DENIED`.
6. **Total Score Mismatch**: Public caller submits valid `q1..q25` all `1` (sum 25) but claims `totalScore: 125` -> `PERMISSION_DENIED`.
7. **Timestamp Forgery on Survey**: Public caller submits `createdAt` set to a past client timestamp instead of `request.time` -> `PERMISSION_DENIED`.
8. **1MB String Exhaustion**: Public caller submits `openQuestions.strengths` with 5000 characters (exceeding 2000 limit) -> `PERMISSION_DENIED`.
9. **Path ID Poisoning**: Public caller submits `/survey_responses/bad$id!@#` -> `PERMISSION_DENIED`.
10. **Email Spoofing (Unverified Admin Email)**: User with `email == 'uptsdnegeribentenna@gmail.com'` and `email_verified == false` tries to list `/survey_responses` -> `PERMISSION_DENIED`.
11. **Privilege Escalation**: Non-admin authenticated user tries to write `/admins/{theirUid}` -> `PERMISSION_DENIED`.
12. **Follow-Up Plan Tampering**: Non-admin user attempts to create or update `/follow_up_plans/plan-1` -> `PERMISSION_DENIED`.
