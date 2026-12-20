/**
 * @author GetHired Contributors
 * @package Scripts
 * @namespace Scripts_Testing_Benchmark
 * @description Samples
 */

// Reviewed ground truth. Public selectors locate blank controls at capture
// time. Answers, dynamic result rows and all applicant details are synthetic.
export type Item = {
    key: string;
    selector: string;
    label: string;
    required: boolean;
    kind: "text" | "number" | "autocomplete" | "dropdown" | "radio" | "navigation";
    expected: string | null;
    options?: string[];
    delayMs?: number;
    prefixSearch?: boolean;
    initial?: string;
};
export type Site = {
    id: string;
    source: string;
    platform: "Greenhouse" | "Lever" | "Ashby" | "Workday";
    root: string;
    items: Item[];
};
const first: Item = {
    key: "first",
    selector: "#first_name",
    label: "First Name",
    required: true,
    kind: "text",
    expected: "Robin",
};
const email: Item = {
    key: "email",
    selector: "#email",
    label: "Email",
    required: true,
    kind: "text",
    expected: "robin@example.invalid",
};
const school: Item = {
    key: "school",
    selector: "#school--0",
    label: "School",
    required: true,
    kind: "autocomplete",
    expected: "University of Illinois at Urbana-Champaign",
    options: ["University of Illinois Chicago", "University of Illinois at Urbana-Champaign"],
};
const degree: Item = {
    key: "degree",
    selector: "#degree--0",
    label: "Degree",
    required: true,
    kind: "autocomplete",
    expected: "Bachelor of Science",
    options: ["Master of Science", "Bachelor of Science"],
};
const location: Item = {
    key: "location",
    selector: 'input[name="location"]',
    label: "Current location",
    required: true,
    kind: "autocomplete",
    expected: "Chicago, IL",
    options: ["Chicago Heights, IL", "Chicago, IL"],
};
const company: Item = {
    key: "company",
    selector: 'input[name="org"]',
    label: "Current company",
    required: false,
    kind: "text",
    expected: "Northwind Labs",
};
const ashbyLocation: Item = {
    ...location,
    selector: "input.ashby-application-form-input-autocomplete",
    label: "Location",
};
const ashbyName: Item = {
    key: "name",
    selector: "#_systemfield_name",
    label: "Full Name",
    required: true,
    kind: "text",
    expected: "Robin Lee",
};

const months = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
];
const network: Item = {
    key: "network",
    selector: 'input[name="urls[LinkedIn]"]',
    label: "LinkedIn URL",
    required: true,
    kind: "text",
    expected: "https://example.invalid/robin-network",
};

export const sites: Site[] = [
    {
        id: "mthree",
        platform: "Greenhouse",
        source: "https://job-boards.greenhouse.io/mthreerecruitingportal/jobs/4713126006",
        root: "form#application-form",
        items: [
            first,
            { ...first, key: "last", selector: "#last_name", label: "Last Name", expected: "Lee" },
            email,
            { ...location, selector: "#candidate-location", label: "Location (City)" },
            school,
            degree,
            {
                key: "pronouns",
                selector: "#question_8688087006",
                label: "What are your preferred pronouns?",
                required: true,
                kind: "autocomplete",
                expected: null,
            },
        ],
    },
    {
        id: "headlands",
        platform: "Greenhouse",
        source: "https://job-boards.greenhouse.io/headlandstechnologiesllc/jobs/4336806009",
        root: "form#application-form",
        items: [
            {
                ...first,
                key: "preferred",
                selector: "#preferred_name",
                label: "Preferred First Name",
                required: false,
                expected: "Rob",
            },
            { ...email, initial: "edited@example.invalid", expected: null },
            {
                ...school,
                expected: "University of Illinois Urbana-Champaign",
                options: ["University of Illinois Chicago", "University of Illinois Urbana-Champaign"],
            },
            degree,
            {
                key: "month",
                selector: "#start-month--0",
                label: "Start date month",
                required: false,
                kind: "autocomplete",
                expected: "September",
                options: months,
            },
            {
                key: "year",
                selector: "#start-year--0",
                label: "Start date year",
                required: true,
                kind: "number",
                expected: "2021",
            },
        ],
    },
    {
        id: "palantir",
        platform: "Lever",
        source: "https://jobs.lever.co/palantir/d372c805-d0cd-4a10-9522-fbecc78d6f3e/apply",
        root: "form#application-form",
        items: [
            { ...ashbyName, selector: 'input[name="name"]', label: "Full name" },
            { ...email, selector: 'input[name="email"]' },
            location,
            company,
            {
                key: "github",
                selector: 'input[name="urls[GitHub]"]',
                label: "GitHub URL",
                required: false,
                kind: "text",
                expected: "https://example.invalid/robin",
            },
        ],
    },
    {
        id: "innovative",
        platform: "Lever",
        source: "https://jobs.lever.co/innovativesol-2/398b2b92-a60f-43b7-acb4-30717addf359/apply",
        root: "form#application-form",
        items: [
            {
                key: "destination",
                selector: "select.opportunity-location",
                label: "Which location are you applying for?",
                required: false,
                kind: "dropdown",
                expected: "Austin, TX",
                options: [
                    "Remote",
                    "Atlanta, GA",
                    "Austin, TX",
                    "Boston, MA",
                    "Buffalo, NY",
                    "Nashville, TN",
                    "Washington, DC",
                ],
            },
            { ...location, required: false },
            { ...company, required: true },
            { ...email, selector: 'input[name="email"]' },
        ],
    },
    {
        id: "lm-studio",
        platform: "Ashby",
        source: "https://jobs.ashbyhq.com/lm-studio/bd889236-2c5c-4c78-ad2f-2e7f84fe8717/application",
        root: ".ashby-application-form-container",
        items: [
            { ...ashbyName, label: "Your name" },
            { ...email, selector: "#_systemfield_email" },
            { ...ashbyLocation, label: "Where are you located?" },
            {
                key: "customer",
                selector:
                    ".ashby-application-form-field-entry:has(#_systemfield_name) + .ashby-application-form-field-entry > .ashby-application-form-input-yesno",
                label: "Are you an LM Studio user?",
                required: true,
                kind: "radio",
                expected: null,
            },
        ],
    },
    {
        id: "spruce",
        platform: "Ashby",
        source: "https://jobs.ashbyhq.com/spruceid/3d182b7f-482e-45b2-8668-f04f0b5fda8e/application",
        root: ".ashby-application-form-container",
        items: [
            ashbyName,
            { ...email, selector: "#_systemfield_email" },
            ashbyLocation,
            {
                key: "phone",
                selector: 'input[type="tel"]',
                label: "Phone Number",
                required: false,
                kind: "text",
                expected: "+13125550123",
            },
        ],
    },
    // A careers-page language menu is never an application target.
    {
        id: "workday-careers",
        platform: "Workday",
        source: "https://workday.wd5.myworkdayjobs.com/en-US/workday",
        root: '[data-automation-id="utilityButtonBar"]',
        items: [
            {
                key: "language",
                selector: "#languageSelectorButton",
                label: "English",
                required: false,
                kind: "navigation",
                expected: null,
            },
        ],
    },
    {
        id: "tenberke",
        platform: "Greenhouse",
        source: "https://job-boards.greenhouse.io/tenberke/jobs/7523494002",
        root: "form#application-form",
        items: [
            email,
            {
                ...location,
                selector: "#candidate-location",
                label: "Location (City)",
                options: ["Chicago Heights, IL", "Chicago, IL", "Chicago Ridge, IL"],
            },
            {
                ...school,
                expected: "Univ of Illinois at Urbana-Champaign",
                options: [
                    "University of Illinois Chicago",
                    "Univ of Illinois at Urbana-Champaign",
                    "University of Illinois Springfield",
                ],
            },
            { ...degree, required: true, expected: "B.S.", options: ["B.A.", "B.S.", "M.S."] },
            {
                key: "month",
                selector: "#end-month--0",
                label: "End date month",
                required: true,
                kind: "autocomplete",
                expected: "June",
                options: months,
            },
            {
                key: "year",
                selector: "#end-year--0",
                label: "End date year",
                required: true,
                kind: "number",
                expected: "2025",
            },
        ],
    },
    {
        id: "trace3",
        platform: "Greenhouse",
        source: "https://job-boards.greenhouse.io/trace3/jobs/595111",
        root: "form#application-form",
        items: [
            email,
            {
                key: "phone",
                selector: "#phone",
                label: "Phone",
                required: true,
                kind: "text",
                expected: "+13125550123",
            },
            {
                ...location,
                selector: "#candidate-location",
                label: "Location (City)",
                options: ["Chicago Heights, IL", "Chicago, IL", "Chicago Ridge, IL"],
            },
            {
                ...school,
                required: false,
                prefixSearch: true,
                options: [
                    "University of Illinois Chicago",
                    "University of Illinois Springfield",
                    "University of Illinois at Urbana-Champaign",
                ],
            },
            { ...degree, required: false, expected: "BSc", options: ["BA", "BSc", "MSc"] },
            {
                key: "company",
                selector: "#question_12586735",
                label: "Current Company",
                required: false,
                kind: "text",
                expected: "Northwind Labs",
            },
        ],
    },
    {
        id: "cgs",
        platform: "Lever",
        source: "https://jobs.lever.co/cgsfederal/e75b2cbd-c402-4fa1-a30f-032f2367342a/apply",
        root: "form#application-form",
        items: [
            {
                key: "destination",
                selector: "select.opportunity-location",
                label: "Which location are you applying for?",
                required: true,
                kind: "dropdown",
                expected: "Austin, TX",
                options: ["Dallas, TX", "Remote", "Hybrid", "Austin, TX"],
            },
            { ...email, selector: 'input[name="email"]' },
            {
                ...location,
                required: false,
                options: ["Chicago Heights, IL", "Chicago Ridge, IL", "Chicago, IL", "Chicago, WI"],
                delayMs: 180,
            },
            { ...network, required: false },
            {
                key: "pay",
                selector: 'input.card-field-input[name$="[field3]"]',
                label: "Please Enter Your Ideal Annual Compensation In $00.00 Formatting.",
                required: true,
                kind: "text",
                expected: null,
            },
        ],
    },
    {
        id: "nuvacore",
        platform: "Lever",
        source: "https://jobs.lever.co/nuvacore/7e83c257-7278-43b9-83a4-53bed981c8ec/apply",
        root: "form#application-form",
        items: [
            {
                key: "destination",
                selector: "select.opportunity-location",
                label: "Which location are you applying for?",
                required: false,
                kind: "dropdown",
                expected: "Austin, TX",
                options: ["Austin, TX", "Santa Clara, CA"],
            },
            {
                key: "phone",
                selector: 'input[name="phone"]',
                label: "Phone",
                required: true,
                kind: "text",
                expected: "+13125550123",
            },
            { ...email, selector: 'input[name="email"]' },
            {
                ...location,
                required: true,
                options: ["Chicago Heights, IL", "Chicago Ridge, IL", "Chicago, IL", "Chicago, WI"],
                delayMs: 350,
            },
            network,
            {
                key: "gender",
                selector: 'select[name="eeo[gender]"]',
                label: "Gender",
                required: false,
                kind: "dropdown",
                expected: null,
                options: ["Male", "Female", "Decline to self-identify"],
            },
        ],
    },
    {
        id: "chainlink-labs",
        platform: "Ashby",
        source: "https://jobs.ashbyhq.com/chainlink-labs/1bb1cef4-a656-49ea-8d08-55443aa41617/application",
        root: ".ashby-application-form-container",
        items: [
            { ...ashbyName, label: "Name" },
            { ...email, selector: "#_systemfield_email" },
            { ...ashbyLocation, options: ["Chicago, IL", "Chicago Heights, IL"] },
            {
                key: "sponsorship",
                selector: ".ashby-application-form-field-entry:nth-child(2) > .ashby-application-form-input-yesno",
                label: "Do you require Visa sponsorship to work in your location?",
                required: true,
                kind: "radio",
                expected: null,
            },
            {
                key: "experience",
                selector: ".ashby-application-form-field-entry:nth-child(4) > .ashby-application-form-input-yesno",
                label: "Do you have blockchain/crypto experience?",
                required: true,
                kind: "radio",
                expected: null,
            },
        ],
    },
    {
        id: "trust-wallet",
        platform: "Ashby",
        source: "https://jobs.ashbyhq.com/trust-wallet/a0ad19ba-c92d-46c4-81ee-bd6faba464db/application",
        root: ".ashby-application-form-container",
        items: [
            { ...email, selector: "#_systemfield_email" },
            { ...ashbyLocation, delayMs: 300 },
            {
                key: "phone",
                selector: 'input[type="tel"]',
                label: "Local phone number",
                required: true,
                kind: "text",
                expected: "+13125550123",
            },
            {
                key: "sponsorship",
                selector: ".ashby-application-form-input-yesno",
                label: "Do you require visa sponsorship where you're based?",
                required: true,
                kind: "radio",
                expected: null,
            },
        ],
    },
];
