// Trial page (branch try-react-astryx): the CV check of #/cv rebuilt in React with Astryx components (Stone theme).
// The scoring is the site's own code, imported unchanged: js/atsscore.js atsReport() and js/ats.js (skills, PDF reading).
// Paths and their CV keywords come from supabase/seed.sql (scripts/paths-from-seed.mjs → src/paths.json); no Supabase
// call, no account, nothing saved or sent: the CV stays in the page, as on the live site.
import { useMemo, useState } from "react";
import { AppShell } from "@astryxdesign/core/AppShell";
import { TopNav, TopNavHeading, TopNavItem } from "@astryxdesign/core/TopNav";
import { Layout } from "@astryxdesign/core/Layout";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Grid } from "@astryxdesign/core/Grid";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { TextArea } from "@astryxdesign/core/TextArea";
import { Selector } from "@astryxdesign/core/Selector";
import { FileInput } from "@astryxdesign/core/FileInput";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { List, ListItem } from "@astryxdesign/core/List";
import { Badge } from "@astryxdesign/core/Badge";
import { Token } from "@astryxdesign/core/Token";
import { Banner } from "@astryxdesign/core/Banner";
import { Blockquote } from "@astryxdesign/core/Blockquote";
import { Tab, TabList } from "@astryxdesign/core/TabList";
import { atsReport } from "../../js/atsscore.js";
import { extractSkills, readCvFile } from "../../js/ats.js";
import PATHS from "./paths.json";

const SITE = "../../"; // the live app, from /js/next-build/
const variantOf = (score) => (score >= 70 ? "success" : score >= 40 ? "warning" : "error");

// A made-up junior CV, like the site's "See an example score" (js/samplecv.js), with the path's first keywords.
function exampleCv(p) {
  const have = p.keywords.slice(0, 5).join(", ");
  return [
    "Alex Martin", `Junior ${p.jobTitles[0] || p.name}`, "alex.martin@example.com · +33 6 00 00 00 00 · Lyon", "",
    "Summary", `Junior ${p.name}, curious and reliable, looking for a first permanent role.`, "",
    "Skills", have, "",
    "Experience", `${p.name} (work-study) · Northwind (a made-up company) · 2024 – 2025`,
    `- Built a weekly tracking report with ${p.keywords[0] || "Excel"} for the team, cutting preparation time by 30%.`,
    "- Responsible for team meetings and daily tasks.", "- Helped on various internal projects.", "",
    "Education", "Master's degree, Université Lyon 2 · 2025",
  ].join("\n");
}

export default function CvCheck() {
  const [pathId, setPathId] = useState("da");
  const [text, setText] = useState("");
  const [columns, setColumns] = useState(false);
  const [file, setFile] = useState(null);
  const [fileError, setFileError] = useState(null);
  const p = PATHS.find((x) => x.id === pathId) || PATHS[0];

  const report = useMemo(() => {
    if (!text.trim()) return null;
    const required = extractSkills(p.keywords.join(" ; ")).map((s) => s.name);
    return atsReport(text, { required, jobTitles: p.jobTitles, source: "path", columns });
  }, [text, p, columns]);

  const onFile = async (f) => {
    setFile(f); setFileError(null);
    if (!f || Array.isArray(f)) return;
    try {
      const r = await readCvFile(f);
      setText(r.text); setColumns(!!r.columns);
    } catch {
      setFileError("This file could not be read. Try a PDF with selectable text, or paste the text below.");
    }
  };

  const fixes = report ? report.checks.filter((c) => !c.ok).sort((a, b) => b.gain - a.gain) : [];

  return (
    <AppShell
      height="auto"
      topNav={
        <TopNav
          heading={<TopNavHeading heading="HelloKhedma" headingHref={SITE} />}
          startContent={<>
            <TopNavItem label="Home" href={`${SITE}#/`} />
            <TopNavItem label="Offers" href={`${SITE}#/offers`} />
            <TopNavItem label="Training" href={`${SITE}#/training`} />
            <TopNavItem label="CV" href="#" isSelected />
            <TopNavItem label="Interview" href={`${SITE}#/interview`} />
          </>}
          endContent={<Badge label="React + Astryx trial" variant="orange" />}
        />
      }
    >
      <Layout height="auto" contentWidth={1120} padding={6}>
      <VStack gap={6}>
        <VStack gap={2}>
          <Heading level={1} type="display-2">CV check</Heading>
          <Text type="large" color="secondary">Your CV stays on this device: nothing is sent or saved.</Text>
        </VStack>

        <TabList value="check" onChange={() => {}}>
          <Tab label="CV check & ATS score" value="check" />
          <Tab label="CV maker" value="maker" href={`${SITE}#/cv/maker`} />
        </TabList>

        <Card>
          <VStack gap={4}>
            <HStack gap={4} wrap="wrap" vAlign="end">
              <Selector
                label="Career path"
                value={pathId}
                onChange={(v) => v && setPathId(v)}
                options={PATHS.map((x) => ({ value: x.id, label: x.name }))}
                width={280}
              />
              <FileInput label="Your CV (PDF or text)" accept=".pdf,.txt" value={file} onChange={onFile} width={360}
                status={fileError ? { type: "error", message: fileError } : undefined} />
              <Button label="Try an example CV" variant="secondary" onClick={() => { setText(exampleCv(p)); setColumns(false); setFile(null); }} />
            </HStack>
            <TextArea label="Or paste the text of your CV" value={text} onChange={(v) => { setText(v); setColumns(false); }} rows={8}
              placeholder="Paste your CV here…" />
          </VStack>
        </Card>

        {report ? (
          <Grid columns={{ minWidth: 340, max: 2, repeat: "fit" }} gap={6} align="start">
            <Card>
              <VStack gap={4} hAlign="stretch">
                <Heading level={2}>Your CV score</Heading>
                <HStack gap={2} vAlign="end">
                  <Heading level={2} type="display-1">{report.score}</Heading>
                  <Text type="large" color="secondary">/ 100</Text>
                </HStack>
                <ProgressBar label="CV score" isLabelHidden value={report.score} max={100} variant={variantOf(report.score)} />
                <List hasDividers edge="flush" density="compact">
                  {report.parts.map((pt) => (
                    <ListItem key={pt.key} label={pt.label}
                      endContent={<Text weight="semibold" hasTabularNumbers>{`${pt.got} / ${pt.max}`}</Text>} />
                  ))}
                </List>
              </VStack>
            </Card>

            <VStack gap={6}>
              <Card>
                <VStack gap={3}>
                  <Heading level={2}>Fixes that raise your score</Heading>
                  {fixes.length ? (
                    <List hasDividers edge="flush">
                      {fixes.map((c, i) => (
                        <ListItem key={i} align="start" label={c.text} description={<Text type="supporting">{c.fix}</Text>}
                          startContent={<Badge label={`+${c.gain}`} variant={c.gain >= 8 ? "error" : c.gain >= 4 ? "warning" : "neutral"} />} />
                      ))}
                    </List>
                  ) : <Banner status="success" title="Nothing left to fix for this path." />}
                </VStack>
              </Card>

              {report.weak?.length ? (
                <Card>
                  <VStack gap={3}>
                    <Heading level={3}>Lines to strengthen ({report.weak.length})</Heading>
                    <Text color="secondary">Rewrite each one as an achievement: a verb first, then what you did and the result.</Text>
                    {report.weak.slice(0, 5).map((w, i) => (
                      <Blockquote key={i} cite={[!w.verb && "start with a verb", !w.number && "add a number"].filter(Boolean).join(" · ")}>
                        {w.line.length > 160 ? `${w.line.slice(0, 160)}…` : w.line}
                      </Blockquote>
                    ))}
                  </VStack>
                </Card>
              ) : null}

              <Card>
                <VStack gap={3}>
                  <Heading level={3}>Keywords of the {p.name} path</Heading>
                  <HStack gap={2} wrap="wrap">
                    {report.match.matched.map((k) => <Token key={k} label={`✓ ${k}`} color="green" />)}
                    {report.match.missing.map((k) => <Token key={k} label={k} color="gray" />)}
                  </HStack>
                </VStack>
              </Card>
            </VStack>
          </Grid>
        ) : (
          <Banner status="info" title="Add your CV to see its score"
            description="Upload a PDF, paste its text, or try the example CV for the selected path." />
        )}
      </VStack>
      </Layout>
    </AppShell>
  );
}
