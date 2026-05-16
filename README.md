# SafeTrace AI — Humanitarian Intel & Triage Gateway

## 1. Context & Background
SafeTrace AI is an emergency humanitarian intelligence assistant deployed to support the tracking and coordination of Internally Displaced Persons (IDPs) in the North West and South West regions of Cameroon (specifically centered around Bamenda). 

The ongoing Anglophone crisis has displaced over 700,000 people. Field workers operating in these zones often rely on fragmented paper records, voice notes, or informal messaging, leading to a lack of unified data and the exclusion of the most vulnerable individuals (children, elderly, and persons with disabilities).

## 2. Problem Statement
- **Fragmented Data**: No unified registry for aid actors (UNHCR, WFP, local NGOs).
- **Vulnerability Gaps**: Critical cases (unaccompanied minors, medical emergencies) are often buried in raw field reports.
- **Deduplication Issues**: High risk of duplicate registrations due to inconsistent naming and lack of reference checks.
- **Bilingual Barriers**: Need for instant summaries in English, French, and Cameroonian Pidgin for field-wide communication.

## 3. The Solution
SafeTrace AI acts as a **Structured Intelligence Layer**. It uses Large Language Models to parse raw, messy field reports (text or transcripts) into a mathematically scored triage system.

### Key AI Features:
- **Automated Extraction**: Pulls names, ages, origins, and needs from free-form text.
- **Vulnerability Scoring**: A 0-100 deterministic scoring engine based on humanitarian standards (e.g., +30 pts for unaccompanied minors).
- **Bilingual Digest**: Automatic generation of field-ready summaries in **English, French, and Pidgin**.
- **Self-Healing Registry**: Basic deduplication logic that flags >80% similarity matches.

## 4. Technical Architecture

### Model
- **Gemini 1.5 Flash (via Google AI Studio SDK)**: Chosen for its speed, high context window (for long transcripts), and native support for JSON schema enforcement.
- **System Instructions**: Configured for deterministic humanitarian triage and bilingual expansion.

### Database Structure (Firestore)
The system uses a highly structured NoSQL schema defined in `firebase-blueprint.json`:
- **`users`**: RBAC profiles (Admin vs. Field Worker).
- **`idps`**: The core registry containing structured subject data and AI-generated scores.
- **`aid_inventory`**: Real-time tracking of available humanitarian resources.
- **`allocations`**: Mapping records connecting validated IDPs to delivered aid.

### Security & Deployment
- **Firebase Auth**: Google-based identity management.
- **Firestore Security Rules**: Hardened "Fortress" rules that prevent unauthorized PII access or role escalation.
- **Full-Stack Proxy**: An Express backend proxies all Gemini API calls to ensure high-security shielding of API keys.

## 5. Operational Workflow
1. **Intake**: Field workers paste raw notes into the "Field Intake" terminal.
2. **Analysis**: Gemini parses the data, calculates the vulnerability score, and generates summaries.
3. **Audit**: Admins review the "Audit Feed" to validate high-priority (CRITICAL) cases.
4. **Allocation**: Validated records are matched against the inventory for aid distribution.

---
*SafeTrace AI is built for low-connectivity, high-stakes environments where accurate data translates directly to saved lives.*
