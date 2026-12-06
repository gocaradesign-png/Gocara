type ProductShowcaseProps = { variant: "hero" | "audit" | "workflow" };
import styles from "./product-showcase.module.css";

const scores = [["Layout & spacing", 82], ["Visual hierarchy", 71], ["CTA clarity", 68], ["Accessibility", 79]];

export function ProductShowcase({ variant }: ProductShowcaseProps) {
  const compact = variant !== "hero";
  return <div className={`${styles.showcase} ${styles[variant]}`}>
    <div className={styles.topbar}><div><i /><i /><i /></div><span>gocara / northstar homepage</span><b>Share</b></div>
    <div className={styles.body}>
      <aside className={styles.sidebar}><strong>G</strong><span className={styles.active}>⌂</span><span>◇</span><span>◫</span><span>⇄</span></aside>
      <div className={styles.canvas}><div className={styles.canvasLabel}><span>Original</span><small>Desktop · 1440px</small></div><div className={styles.sampleSite}><div className={styles.siteNav}><b>northstar</b><span>Products &nbsp; Pricing &nbsp; Resources</span><i>Get started</i></div><div className={styles.siteHero}><small>THE PLATFORM FOR FOCUSED WORK</small><h3>Make your work<br /><em>move forward.</em></h3><p>One place to plan, create, and move the work that matters.</p><button type="button">Start now</button><div className={styles.siteShape} /></div></div><span className={`${styles.issuePin} ${styles.issuePinOne}`}>1</span><span className={`${styles.issuePin} ${styles.issuePinTwo}`}>2</span></div>
      <aside className={styles.inspector}><div className={styles.scoreHead}><span>UX score</span><strong>78<small>/100</small></strong><em>+16 potential</em></div>{scores.slice(0, compact ? 3 : 4).map(([label, score]) => <div className={styles.miniScore} key={label as string}><span>{label}</span><div><i style={{ width: `${score}%` }} /><b>{score}</b></div></div>)}<div className={styles.finding}><span>HIGH · CTA CLARITY</span><strong>Primary action blends in</strong><p>The CTA has limited contrast against the adjacent content.</p><button type="button">View recommendation →</button></div></aside>
    </div>
    {variant === "workflow" && <div className={styles.workflowOverlay}><span>Before <b>62</b></span><i>→</i><span>After <b>86</b></span></div>}
  </div>;
}
