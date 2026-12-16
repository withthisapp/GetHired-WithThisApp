/**
 * @author GetHired Contributers
 * @package UI Workspace
 * @namespace Root
 * @description Overview
 */

import { sites, type BrowserAPI, type PageState, type Site } from "@get-hired/browser-core";
import { SiteMark } from "@get-hired/ui-browser";
import { SudoButton } from "@sudoui-react/button/styled";
import { SudoNativeSelect } from "@sudoui-react/native-select/styled";
import { SudoTooltip, SudoTooltipContent, SudoTooltipTrigger } from "@sudoui-react/tooltip/styled";
import { ArrowUpRight, Check, CircleHelp, Download, Info, Minus, Slash, TriangleAlert, X } from "lucide-react";
import { checks, exportResults, outcomes, type Result, type Results, type useResults } from "./results.ts";

type Ratings = ReturnType<typeof useResults>;
const icons = { Untested: Minus, Pass: Check, Fail: X, Blocked: TriangleAlert, "N/A": Slash };

function Rating({ site, check, results, record }: Ratings & { site: Site; check: string }) {
    const value = results[site + check] ?? "Untested";
    const Icon = icons[value];
    const label = site + " " + check;
    return <div className="gh-rating" data-result={value} title={label + " · " + value}>
        <Icon size={15} strokeWidth={2.3} aria-hidden="true"/>
        <SudoNativeSelect aria-label={label} value={value} onChange={event => {
            record(site, check, event.currentTarget.value as Result);
        }}>
            {outcomes.map(outcome => <option key={outcome}>{outcome}</option>)}
        </SudoNativeSelect>
    </div>;
}

export function ManualChecks({ site, page, ...ratings }: Ratings & { site: Site; page: PageState }) {
    const failed = page.error || (page.status ?? 0) >= 400;
    return <section className="gh-checklist">
        <h2>Manual checks</h2>
        {checks.map(([check, hint]) => <div key={check} title={hint}>
            {check}<Rating site={site} check={check} {...ratings}/>
        </div>)}
        <p role="status" className={failed ? "gh-error" : ""}>
            {page.error || (page.loading ? "Loading…" : page.status ? "HTTP " + page.status : "Waiting for page")}
        </p>
    </section>;
}

function Summary({ results }: { results: Results }) {
    const values = sites.flatMap(site => checks.map(([name]) => results[site.name + name] ?? "Untested"));
    const count = (status: Result) => values.filter(value => value === status).length;
    const done = values.length - count("Untested");
    const percent = Math.round(done * 100 / values.length);
    return <section className="gh-summary" aria-label="Check progress">
        <div className="gh-completion">
            <div className="gh-meter" aria-hidden="true">
                <svg width="56" height="56" viewBox="0 0 56 56">
                    <circle cx="28" cy="28" r="25"/>
                    <circle cx="28" cy="28" r="25" pathLength={100} strokeDasharray={percent + " 100"}/>
                </svg>
                {percent}%
            </div>
            <div aria-live="polite"><strong>{done} of {values.length}</strong>Checks complete</div>
        </div>
        {outcomes.slice(1).map(status => {
            const Icon = icons[status];
            return <div key={status} data-result={status}>
                <span className="gh-status-icon"><Icon size={17} strokeWidth={2.3}/></span>
                <div><strong>{count(status)}</strong>{status}</div>
            </div>;
        })}
    </section>;
}

export function Overview({ browser, ...ratings }: Ratings & { browser: BrowserAPI }) {
    return <article className="gh-overview">
        <div className="gh-heading">
            <div>
                <h1>Site compatibility</h1>
                <p>Open a job site and record how each step works.</p>
            </div>
            <SudoButton type="button" className="gh-export" onClick={() => exportResults(ratings.results, browser.versions)}>
                <Download size={16}/>Export CSV
            </SudoButton>
        </div>
        <Summary results={ratings.results}/>
        <div className="gh-matrix">
            <table aria-label="Compatibility results">
                <thead><tr><th scope="col">Job site</th>{checks.map(([check, hint]) =>
                    <th key={check} scope="col">
                        <SudoTooltip delayDuration={150}>
                            <SudoTooltipTrigger asChild>
                                <button type="button">{check}<CircleHelp size={13}/></button>
                            </SudoTooltipTrigger>
                            <SudoTooltipContent className="gh-hint" sideOffset={5}>{hint}</SudoTooltipContent>
                        </SudoTooltip>
                    </th>)}</tr></thead>
                <tbody>{sites.map(({ name, label }) => <tr key={name}>
                    <th scope="row"><button type="button" onClick={() => browser.select(name)}>
                        <SiteMark name={name}/>
                        <span>{name}<small>{label}</small></span><ArrowUpRight size={15}/>
                    </button></th>
                    {checks.map(([check]) => <td key={check}><Rating site={name} check={check} {...ratings}/></td>)}
                </tr>)}</tbody>
            </table>
        </div>
        <p className="gh-note"><Info size={15}/>Use test data and stop before submitting. Select a cell to change its result.</p>
    </article>;
}
