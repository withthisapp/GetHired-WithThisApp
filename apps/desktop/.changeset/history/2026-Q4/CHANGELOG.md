# Changelog

## 1.0.0

- Simplify Settings and clarify that the AI task limit applies across tabs.

- Keep applications and confirmations separate for different job paths and recognize the same job when its form reopens.

- Choose Manual, Prepare or Apply in Sol preferences. Control background preparation, memory and document delivery in one place. This release requires a new career database and leaves older databases unchanged.

- Let Sol plan application actions, match evidence and reuse applicant-confirmed facts across wording and languages. Recheck the job, permissions and live field before writing. Track model costs and manage the source, conditions and review interval of each saved fact.

  Prepare job-specific resumes and cover letters from confirmed evidence. Review sources, revise against actual layout or field limits, and attach the current saved version.

  Career storage now requires a new v16 database. Earlier databases remain untouched and cannot be opened by this version.

- Share research across job materials and answers. Let Sol search by meaning, track remaining turns and costs, and deliver a measured draft as soon as it passes independent review. Sol can highlight distinct contributions, check numeric bounds and address several review findings in one revision.

  Choose whether Sol arranges resume sections for each job or keeps Experience first.

- Keep the current resume page in view when zooming, fit the available space, keep controls reachable at high zoom, label messages sent to OpenAI and prevent held Delete from closing multiple tabs.

- Complete missing application answers in the floating indicator. Remember verified answers locally and continue eligible steps automatically.

- Let Sol plan how to remember verified answers and search for them by question.
  Show the same scope across the form and quick answers, preserve it when controls
  reload, and flag corrections on the original saved answer for review.

- Open only career database version 16 and operations database version 4. Keep a backup of older profiles and start with a new career database. Use current draft, font and preference formats. Re-enter contacts and credentials stored only in older formats. Review fields when the assistant omits a source decision.

- Show which resume revision a draft came from, confirm deletion of the entire resume, and distinguish a linked job from a changed resume.

- Let Sol inspect application questions, search confirmed experience, complete supported answers and check the site response before answering follow-ups.

- Explain how a resume can fill contact details and hide the hint while an import awaits review.

- Read the matching job overview in the background when you open an application directly. Continue autofill without replacing your form or losing drafts.

- Show Add shortcut when no job sites are saved. Distinguish loading, errors, empty history and unmatched filters in Applications. Retry a failed initial load.

- Start autofill directly on recognized applications and replace the right sidebar with a compact progress indicator. Prepare resumes and cover letters as their fields appear, including dedicated letter text areas. Honor explicit skip and review choices. Recheck replacement fields and recover matching Ashby job postings. Use an OpenAI key until quit without saving it. Skip unnecessary keychain access during local filling and settings checks.

## 0.2.0

- Autofill skips the Luna step request on clearly identified application forms and reuses decisions for repeated fields and dependent address steps. Supported dropdowns can recover from a missing exact match with a limited Luna decision. Autofill details now shows AI requests, active time, verified writes and fields left for review.

  Autofill resolves familiar history columns locally and skips automatic matching for unsupported Yes/No questions. Unresolved menus and ambiguous fields can still use Luna.

- The assistant opens automatically on job postings and application forms. Luna Decisions checks application links, guest forms and numbered steps. Start autofill to prepare a tailored resume, match application fields and fill supported answers across steps. Sol uses the job description and confirmed experience for open questions. Review sensitive fields and submit the application yourself.

  Configure automatic answers for work authorization by country, pay, employer history, workplace preferences and optional disclosures. Review related country questions together and renew multiple memories at once. The assistant recognizes more location controls and job sources. Sol can prepare a cover letter for review or attach it as a separate PDF when enabled.

  The assistant recognizes countries named in eligibility questions, checks uncertain rule matches again and skips inapplicable agency questions. It verifies Workday source choices and PDF attachments and avoids repeating resume checks on the same step.

  Restore job context on supported application routes, reuse matching resume previews and retry missing attachments. Workday can advance from completed numbered steps with a verified Next button.

  Create pay, employer history and workplace rules as you answer a question. Preview the scope or use the answer once. Office and travel limits can be set independently.

  Application memory prompts for missing answers and suggests where to reuse them. Save company or job preferences, set review intervals and resolve conflicts without silently replacing previous answers.

  Exact answers in scope take priority over uncertain classifications. Luna compares paraphrases and chooses available sources separately. Sol reviews semantic matches. Whole calendar weeks and days can be converted locally without rounding.

  Ordinary answers now default to automatic memory and reuse. Change the suggested scope or use an answer once. Manage learned answers in My details or Career profile. Optional settings enable automatic starts, PDF attachment and numbered step navigation. Set global writing preferences for Sol. The assistant can also fill supported embedded applications and add missing history rows.

  Track applications locally in List, Board and Insights. Review previous attempts, application snapshots, follow-up dates and resume outcomes. Autofill records an attempt and recognizes supported submission confirmations after you submit.

  Choose a default one- or two-page limit in the resume editor. New job analyses use that limit when selecting highlights.

  Preview, export and attach locally typeset LaTeX resumes. Choose Classic, Modern or Compact, check the PDF text and download the editable LaTeX project with its fonts.

  Review core resume evidence, supported requirements and quoted outcomes. Save Workday questionnaire answers after a successful fill and manage scoped reuse in My details.

  Use Show on site to locate an unverified field in either review layout and see whether the field was highlighted or focused. Supported grouped questions focus an available choice without selecting it.

- Show recent jobs first in tailored resumes. Combine technical skills and relevant certifications under one heading and preserve credential details. Find job descriptions across multiple sections and search saved questions for relevant answers. Recognized jobs on Workday, Greenhouse, Lever and Ashby now open, fill, attach PDFs and advance through supported steps by default. Sites may save data immediately. Turn this off in Resume preferences. Existing opt-outs are preserved. Final submission stays manual. The panel prioritizes required questions, groups confirmations and locates missing uploads or acknowledgements on the site. Safe intermediate steps can skip empty optional profile links.

  Workday can prepare the resume during sign-in. Generate and save a password together with filling the registration form. Consent and registration remain manual. Review existing sponsorship answers by country and reuse the current city with confirmation. Short motivation questions include the employer's instructions when drafting.

- Stop now prevents further form writes even while country preferences are saving. Switching jobs on the same site ends the previous autofill run and keeps application histories separate.

  Cover letter review uses the draft for your current writing preferences. Resume preview edits wait for a pending save to finish.

  Restarting for an update blocks new tasks until the app restarts or installation fails. Successful backups now remove unfinished copies left by interrupted upgrades.

- Autofill details now shows Luna token use, estimated cost and cost per verified field. Lever location searches can confirm a selection when the results and hidden location ID sit beside the search input.

  Autofill recognizes more name, current location, work location and campus labels locally. The Luna decision log explains when a plan, field match or menu recovery needs review.

- Open job links in Environment, edit shortcut names and addresses, and drag shortcuts to reorder them. Resume the last workspace screen, tabs and sidebar layout on restart.

- Install Get Hired on macOS, Windows or Linux. Check the installed version and build number in Settings, review stable and beta updates, control startup checks and choose when to restart. The desktop backs up local databases and checks migrations before upgrading.

- Autofill can search beyond initial dropdown suggestions, check a selection after the site redraws it, and wait for country and region changes before filling dependent fields. Stop or type on the site to interrupt a pending search.

  Supported controls now include searchable dropdowns, virtual lists, tree choices, multi-selects, tags and date pickers. Add one choice at a time to existing selections. When the site cannot confirm a match, review the field in the assistant or complete it on the site.

- Ignore outdated job materials and wait for a current form scan before autofilling. Forgetting a job also cancels its pending answer drafts. New AI drafts default to use once, even after clearing a previously saved answer.

- Keep selected highlights and edited wording when moving an experience up or down in a resume.

- Open links or chat with Profile Agent from the same Environment field and describe changes to jobs, projects and bullets. Ask Profile Agent to review work and projects together, then confirm or skip each suggested change independently.

- Explore folders on this device and review suggested changes by experience. Expand sources and star highlights before importing. Authorize OpenAI once per exploration to read up to eight documents automatically with no character cap. Explore JSON and YAML documents, review JSON Resume data offline and choose whether to include build folders when looking for resume files. Save independent projects without an organization and keep parenthesized skill lists together in a single tag.

  Store work, projects, education and certifications separately, with shared highlights and optional links between jobs and projects. Import grouped skills and keep all highlights together. Star bullets to tell the AI which ones you prefer when relevant. Save editable resume selections, tailor a draft to a job and export one- or two-page PDFs and editable DOCX files.

  Organize Career profile into a contact card, five sections and grouped review questions. Search and filter highlights, manage skill groups and open Resumes directly from the sidebar.

  Preview selectable HTML pages as you edit. Customize three templates, fit Letter or A4 pages and check the PDF before export. Review optional Resume Agent suggestions and save approved wording per version without changing your profile.

  Choose automatic resume length and opt in to preparing job materials while browsing. Reuse saved applications across steps, preview the resume alongside the posting and fill reviewed fields from complete work, project and education histories.

  Prepare job materials on loaded background tabs with a shared AI queue. Review progress, pause, cancel or retry jobs, and set concurrency in Settings. Job preparation survives tab changes while field writes remain tied to the active page.

  Recognize application forms, registration, sign-in and verification steps in the toolbar. Carry the selected job across application tabs and keep edits, field matches and save choices when closing the assistant. Manage local website accounts in Settings, generate registration passwords and opt in to automatic sign-in per site.

  Save a reviewed form answer for one job or reuse it across applications. Update contact details while filling and manage saved answers in Career profile. Match equivalent questions without sending saved answers to AI.

## 0.1.0

### Minor Changes

- 51ba2cb: Open six job sites in a dedicated browser, check application flows and export the compatibility results as CSV. Pages and sign-in popups share a desktop Chromium User-Agent and a persistent profile. The workspace follows the system color scheme and supports a collapsible sidebar and keyboard shortcuts. The sidebar and desktop icon use the three-line get-hired.withthis.app wordmark.

  Build a career profile on this device and filter confirmed bullets by technology, skill or competency. Manage shared tags and their aliases in the tag library. Existing keywords carry over as unclassified tags. Private notes stay out of the resume.

  Manage an encrypted personal OpenAI API key in Settings. Open the application assistant to match fields with GPT-6 Luna, analyze job requirements and draft answers with GPT-6.2 Sol. Review the supporting bullets and confirm each field individually before writing to the page.
