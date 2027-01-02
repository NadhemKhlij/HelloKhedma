// Skill extraction and CV ↔ offer matching. Runs entirely in the browser: CV text never leaves the device.
//
// SKILLS is a dictionary of [canonical name, category, aliases]. Aliases are matched case- and
// accent-insensitively on word boundaries, in English and French. The career-path keywords from the
// database are added at runtime (addKeywords), so every path keyword is detectable too.
// Course index entries (content/courses/index.json) must use these canonical names so missing skills link to a course.
// A tool or certification is its own skill, never an alias of a different one (a CISM is not a CISSP, HubSpot is not only
// marketing automation); a product may also be an alias of its family (HubSpot, Pipedrive and Salesforce are CRMs).
// The French labels of js/fr/skills.js (what a French page shows, i18n.js skillLabel) are matched as aliases too.
// optionalSkills() tells the skills an offer only calls nice to have; matchSkills() weighs them half (ROADMAP 5.4).
//
// CV files: readCvFile() reads PDF (pdf.js 4.4.168 from cdnjs, loaded only when needed; pdfLayout() puts columns in
// reading order, rejoins words split at line ends and wrapped lines, and finds bullets drawn as shapes) or plain text.
// CV texts are stored by js/cvs.js in localStorage ("hk.cvs") only; they leave the browser only in the opt-in cases of
// CLAUDE.md (the user's confirmed AI rewrite in tailor.js, the opt-in account copy, the mock interview's CV questions).

import SKILLS_FR from "./fr/skills.js";

export const SKILLS = [
  // Languages
  ["SQL", "Languages", ["sql", "t-sql", "pl/sql", "plsql", "tsql"]],
  ["Python", "Languages", ["python"]],
  ["Java", "Languages", ["java"]],
  ["Scala", "Languages", ["scala"]],
  ["JavaScript", "Languages", ["javascript", "js", "typescript", "node.js", "nodejs"]],
  ["C#", "Languages", ["c#", ".net", "dotnet"]],
  ["Bash", "Languages", ["bash", "shell", "shell scripting", "scripting shell"]],
  ["PowerShell", "Languages", ["powershell"]],
  ["Golang", "Languages", ["golang"]],
  ["VBA", "Languages", ["vba"]],
  ["DAX", "Languages", ["dax"]],
  // Data & BI
  ["ETL", "Data & BI", ["etl"]],
  ["ELT", "Data & BI", ["elt"]],
  ["Spark", "Data & BI", ["spark", "pyspark", "apache spark"]],
  ["Lakehouse", "Data & BI", ["lakehouse", "delta lake", "apache iceberg", "iceberg tables", "apache hudi", "medallion architecture"]],
  ["Airflow", "Data & BI", ["airflow", "apache airflow"]],
  ["dbt", "Data & BI", ["dbt"]],
  ["Kafka", "Data & BI", ["kafka"]],
  ["Databricks", "Data & BI", ["databricks"]],
  ["Microsoft Fabric", "Data & BI", ["microsoft fabric", "fabric lakehouse", "onelake", "dp-700"]],
  ["Snowflake", "Data & BI", ["snowflake"]],
  ["BigQuery", "Data & BI", ["bigquery", "big query"]],
  ["Redshift", "Data & BI", ["redshift", "amazon redshift"]],
  ["Hadoop", "Data & BI", ["hadoop", "hive", "hdfs"]],
  ["Talend", "Data & BI", ["talend"]],
  ["Informatica", "Data & BI", ["informatica"]],
  ["Data modeling", "Data & BI", ["data modeling", "data modelling", "modelisation de donnees", "modelisation des donnees", "star schema", "schema en etoile"]],
  ["Data warehouse", "Data & BI", ["data warehouse", "datawarehouse", "entrepot de donnees", "dwh"]],
  ["Data lake", "Data & BI", ["data lake", "datalake", "lakehouse"]],
  ["Data quality", "Data & BI", ["data quality", "qualite des donnees", "qualite de donnees"]],
  ["Data cleaning", "Data & BI", ["data cleaning", "data cleansing", "nettoyage des donnees", "nettoyage de donnees"]],
  ["Power BI", "Data & BI", ["power bi", "powerbi"]],
  ["Tableau", "Data & BI", ["tableau software", "tableau desktop", "tableau"]],
  ["Looker", "Data & BI", ["looker", "looker studio", "data studio"]],
  ["Qlik", "Data & BI", ["qlik", "qlikview", "qlik sense"]],
  ["Excel", "Data & BI", ["excel", "pivot tables", "pivot table"]],
  ["PowerPoint", "Tools", ["powerpoint", "power point"]],
  ["Pandas", "Data & BI", ["pandas"]],
  ["NumPy", "Data & BI", ["numpy"]],
  ["Scikit-learn", "Data & BI", ["scikit-learn", "sklearn", "scikit learn"]],
  ["Machine learning", "Data & BI", ["machine learning", "apprentissage automatique", "ml"]],
  // AI engineering (AI engineer track and AI Engineer path, content/ai/)
  ["LLM", "AI & LLM", ["llm", "llms", "large language model", "large language models", "generative ai", "genai", "gen ai", "ia generative", "intelligence artificielle generative"]],
  ["Prompt engineering", "AI & LLM", ["prompt engineering", "prompting", "prompt design"]],
  ["Claude API", "AI & LLM", ["claude api", "anthropic api", "anthropic", "claude sonnet", "claude opus"]],
  ["AI agents", "AI & LLM", ["ai agent", "ai agents", "agentic", "agents ia", "agent ia", "multi-agent"]],
  ["RAG", "AI & LLM", ["rag", "retrieval augmented generation", "retrieval-augmented generation"]],
  ["Vector database", "AI & LLM", ["vector database", "vector db", "pgvector", "pinecone", "qdrant", "weaviate", "chromadb", "embeddings"]],
  ["LLMOps", "AI & LLM", ["llmops", "mlops", "ai observability", "llm evaluation", "llm evals"]],
  ["AI coding tools", "AI & LLM", ["claude code", "github copilot", "copilot", "cursor ai"]],
  ["LangChain", "AI & LLM", ["langchain", "langgraph", "llamaindex"]],
  ["OpenAI API", "AI & LLM", ["openai", "chatgpt api", "gpt-4", "gpt-5"]],
  ["Statistics", "Data & BI", ["statistics", "statistiques", "statistical", "statistique"]],
  ["A/B testing", "Data & BI", ["a/b testing", "ab testing", "a/b test", "tests a/b"]],
  ["Data visualization", "Data & BI", ["data visualization", "data visualisation", "dataviz", "visualisation de donnees"]],
  ["Matplotlib", "Data & BI", ["matplotlib", "seaborn", "plotly"]],
  ["KPI", "Data & BI", ["kpi", "kpis", "indicateurs de performance"]],
  // Plain "SAS" is also a French company form (e.g. "Acme SAS"), so only specific forms count.
  ["SAS", "Data & BI", ["sas base", "sas enterprise", "sas viya", "sas programming", "langage sas", "sas/stat"]],
  // Databases
  ["PostgreSQL", "Databases", ["postgresql", "postgres"]],
  ["MySQL", "Databases", ["mysql"]],
  ["SQL Server", "Databases", ["sql server", "mssql", "ssis", "ssrs"]],
  ["Oracle", "Databases", ["oracle"]],
  ["MongoDB", "Databases", ["mongodb", "mongo"]],
  ["NoSQL", "Databases", ["nosql"]],
  ["Elasticsearch", "Databases", ["elasticsearch", "elastic search", "elk"]],
  // Capital markets / CIB (2026-11-24, owner preparing application support interviews in investment banks; courses
  // cib-products and cib-trade-lifecycle). No bare "var" (code), "taux" (any rate), "options" or "summit" (common words).
  ["Capital markets", "Capital markets", ["capital markets", "marches de capitaux", "finance de marche", "marches financiers", "cib",
    "corporate and investment banking", "investment banking", "banque de financement et d'investissement", "bfi", "salle de marche", "salles de marche"]],
  ["Derivatives", "Capital markets", ["derivatives", "derivative", "produits derives", "otc derivatives", "derives otc", "interest rate swap", "interest rate swaps",
    "irs", "credit default swap", "credit default swaps", "cds", "futures"]],
  ["Fixed income", "Capital markets", ["fixed income", "bonds", "obligations", "obligataire", "produits de taux", "money market", "marche monetaire", "repo"]],
  ["FX", "Capital markets", ["fx", "forex", "foreign exchange", "marche des changes", "fx swap", "fx swaps", "ndf"]],
  ["Trade lifecycle", "Capital markets", ["trade lifecycle", "trade life cycle", "cycle de vie des operations", "cycle de vie des trades", "front office",
    "middle office", "back office", "front-to-back", "front to back", "trade booking"]],
  ["Murex", "Capital markets", ["murex", "mx.3", "mx3"]],
  ["Calypso", "Capital markets", ["calypso"]],
  ["Trading systems", "Capital markets", ["sophis", "fusion invest", "orchestrade", "kondor", "opics", "summit ft", "finastra summit", "front arena"]],
  ["SWIFT", "Capital markets", ["swift", "mt103", "mt202", "mt300", "mt320", "mt540", "mt541", "mt542", "mt543", "iso 20022"]],
  ["Settlement", "Capital markets", ["settlement", "settlements", "reglement-livraison", "reglement livraison", "dvp", "nostro", "reconciliation", "rapprochement"]],
  ["Market risk", "Capital markets", ["market risk", "risque de marche", "value at risk", "sensitivities", "greeks", "pnl", "p&l explain", "pnl explain"]],
  ["Collateral management", "Capital markets", ["collateral", "collateral management", "margin call", "margin calls", "appel de marge", "appels de marge", "isda", "csa"]],
  ["Regulatory reporting", "Capital markets", ["regulatory reporting", "reporting reglementaire", "emir", "mifid", "mifid ii", "mifir", "sftr", "dodd-frank"]],
  ["Market data", "Capital markets", ["market data", "donnees de marche", "bloomberg", "reuters", "refinitiv", "eikon"]],
  // Software development (audit 2026-11-23: a "Java Fullstack, strong backend" offer only showed Java and Oracle, so a
  // support CV with those two "covered" it 100%). No bare "react" (a common verb) or "spring" (the season).
  ["Backend development", "Software development", ["backend", "back-end", "back end"]],
  ["Frontend development", "Software development", ["frontend", "front-end", "front end"]],
  ["Fullstack development", "Software development", ["fullstack", "full-stack", "full stack"]],
  ["Spring", "Software development", ["spring boot", "spring framework", "spring mvc", "spring cloud", "spring batch", "spring data", "spring security"]],
  ["Angular", "Software development", ["angular", "angularjs"]],
  ["React", "Software development", ["reactjs", "react.js", "react js", "react native", "redux"]],
  ["Vue.js", "Software development", ["vue.js", "vuejs", "nuxt"]],
  ["Microservices", "Software development", ["microservices", "micro-services", "microservice", "micro-service"]],
  ["Hibernate", "Software development", ["hibernate", "jpa"]],
  ["Unit testing", "Software development", ["unit tests", "unit testing", "junit", "jest", "pytest", "tests unitaires"]],
  ["Object-oriented programming", "Software development", ["object-oriented", "object oriented", "oop", "programmation objet", "programmation orientee objet"]],
  ["HTML/CSS", "Software development", ["html", "html5", "css", "css3"]],
  // Cloud & DevOps
  ["AWS", "Cloud & DevOps", ["aws", "amazon web services", "s3", "glue", "lambda"]],
  ["Azure", "Cloud & DevOps", ["azure", "azure data factory", "adf", "synapse"]],
  ["GCP", "Cloud & DevOps", ["gcp", "google cloud", "google cloud platform"]],
  ["Docker", "Cloud & DevOps", ["docker", "conteneurs", "containers"]],
  ["Kubernetes", "Cloud & DevOps", ["kubernetes", "k8s", "openshift"]],
  ["Argo CD", "Cloud & DevOps", ["argo cd", "argocd", "gitops", "flux cd", "fluxcd"]],
  ["Terraform", "Cloud & DevOps", ["terraform", "opentofu"]],
  ["Ansible", "Cloud & DevOps", ["ansible"]],
  ["Helm", "Cloud & DevOps", ["helm", "helm charts"]],
  ["CI/CD", "Cloud & DevOps", ["ci/cd", "cicd", "ci cd", "jenkins", "github actions", "gitlab ci", "azure devops"]],
  ["Git", "Cloud & DevOps", ["git", "github", "gitlab", "bitbucket"]],
  ["Linux", "Cloud & DevOps", ["linux", "unix", "red hat", "ubuntu"]],
  ["Windows Server", "Cloud & DevOps", ["windows server", "active directory"]],
  ["REST API", "Cloud & DevOps", ["rest api", "rest apis", "api rest", "restful", "apis rest", "web services", "webservices"]],
  ["Postman", "Cloud & DevOps", ["postman"]],
  // Support & IT operations
  ["ITIL", "Support & IT", ["itil"]],
  ["ServiceNow", "Support & IT", ["servicenow", "service now"]],
  ["Jira Service Management", "Support & IT", ["jira service management", "jsm", "jira service desk"]],
  ["Incident management", "Support & IT", ["incident management", "gestion des incidents", "gestion d'incidents", "incidents", "incident"]],
  // French support offers (audit 2026-11-23: most of them named 0 to 2 known skills, so they showed "Fit: n/a").
  ["Application support", "Support & IT", ["application support", "applications support", "production support", "support applicatif", "support applicatifs",
    "support de production", "support n2", "support n3", "support niveau 2", "support niveau 3", "support de niveau 2", "support de niveau 3", "l2 support", "l3 support"]],
  ["User support", "Support & IT", ["user support", "end-user support", "support utilisateurs", "support utilisateur", "assistance utilisateurs", "support fonctionnel", "helpdesk", "help desk", "service desk"]],
  ["Run / MCO", "Support & IT", ["mco", "maintien en condition operationnelle", "maintien en conditions operationnelles", "run informatique", "maintenance applicative", "tma"]],
  ["Ticketing", "Support & IT", ["ticketing", "ticket", "tickets", "gestion des tickets", "gestion de tickets"]],
  ["Troubleshooting", "Support & IT", ["troubleshooting", "diagnostic", "diagnostics", "depannage"]],
  ["Release management", "Support & IT", ["release management", "mise en production", "mises en production", "deploiement", "deploiements", "gestion des releases"]],
  ["Technical documentation", "Support & IT", ["technical documentation", "documentation technique", "knowledge base", "base de connaissance", "base de connaissances", "modes operatoires", "redaction de procedures"]],
  ["Problem management", "Support & IT", ["problem management", "gestion des problemes"]],
  ["Root cause analysis", "Support & IT", ["root cause analysis", "rca", "analyse des causes"]],
  ["Monitoring", "Support & IT", ["monitoring", "supervision", "observability", "observabilite"]],
  ["Grafana", "Support & IT", ["grafana"]],
  ["Prometheus", "Support & IT", ["prometheus", "promql"]],
  ["Kibana", "Support & IT", ["kibana"]],
  ["Splunk", "Support & IT", ["splunk"]],
  ["Dynatrace", "Support & IT", ["dynatrace", "datadog", "nagios", "zabbix", "centreon", "appdynamics"]],
  ["Log analysis", "Support & IT", ["log analysis", "analyse de logs", "analyse des logs", "logs"]],
  ["SLA", "Support & IT", ["sla", "slas"]],
  ["On-call", "Support & IT", ["on-call", "on call", "astreinte", "astreintes"]],
  ["Batch scheduling", "Support & IT", ["control-m", "autosys", "ordonnanceur", "ordonnancement", "vtom", "dollar universe", "$universe"]],
  ["Tomcat", "Support & IT", ["tomcat", "jboss", "wildfly", "weblogic", "websphere", "jvm"]],
  // Methods & business
  ["Agile", "Methods", ["agile", "agilite", "methodes agiles"]],
  ["Scrum", "Methods", ["scrum"]],
  ["Kanban", "Methods", ["kanban"]],
  ["SAFe", "Methods", ["safe agile", "scaled agile", "framework safe", "methode safe", "safe popm", "popm", "safe agilist", "pi planning"]],
  ["User stories", "Methods", ["user stories", "user story", "recits utilisateurs"]],
  // No bare "bdd": "base de donnees" in French offers.
  ["Gherkin", "Methods", ["gherkin", "given/when/then", "given when then", "given-when-then", "cucumber", "behavior driven development", "behaviour driven development", "behavior-driven development", "behaviour-driven development"]],
  ["Acceptance criteria", "Methods", ["acceptance criteria", "criteres d'acceptation", "criteres d'acceptance"]],
  ["Wireframing", "Methods", ["wireframe", "wireframes", "wireframing", "prototyping", "prototypage", "maquettage"]],
  ["Requirements gathering", "Methods", ["requirements gathering", "recueil des besoins", "expression de besoins", "expression des besoins", "specifications fonctionnelles", "functional specifications", "business requirements"]],
  ["BPMN", "Methods", ["bpmn"]],
  ["UML", "Methods", ["uml"]],
  ["Process mapping", "Methods", ["process mapping", "cartographie des processus", "modelisation des processus"]],
  ["Gap analysis", "Methods", ["gap analysis", "analyse des ecarts"]],
  ["UAT", "Methods", ["uat", "user acceptance", "recette", "tests d'acceptation"]],
  ["Stakeholder management", "Methods", ["stakeholder management", "stakeholders", "parties prenantes"]],
  ["Data storytelling", "Methods", ["data storytelling", "storytelling"]],
  // Product & project (Product Owner "po" and Project Manager "pm" paths, 2026-11-19)
  ["Product management", "Product & project", ["product management", "gestion de produit", "management produit", "product manager"]],
  ["Product discovery", "Product & project", ["product discovery", "discovery produit", "user research", "user interviews", "customer interviews", "entretiens utilisateurs", "recherche utilisateur"]],
  ["Product roadmap", "Product & project", ["product roadmap", "roadmap produit", "roadmapping", "feuille de route produit"]],
  ["Backlog management", "Product & project", ["product backlog", "backlog management", "backlog refinement", "backlog grooming", "gestion du backlog", "affinage du backlog", "backlog produit"]],
  ["Prioritization", "Product & project", ["prioritization", "prioritisation", "priorisation", "moscow", "rice scoring", "rice framework", "wsjf"]],
  ["OKR", "Product & project", ["okr", "okrs", "objectives and key results"]],
  ["Product analytics", "Product & project", ["product analytics", "analytics produit", "mixpanel", "amplitude analytics", "funnel analysis", "retention analysis"]],
  ["PSPO", "Product & project", ["pspo", "cspo", "professional scrum product owner", "certified scrum product owner"]],
  ["Project management", "Product & project", ["project management", "gestion de projet", "gestion de projets", "conduite de projet", "pilotage de projet", "management de projet"]],
  ["PMO", "Product & project", ["pmo", "project management office", "portfolio management", "gestion de portefeuille de projets", "ppm"]],
  ["Project planning", "Product & project", ["project planning", "planification de projet", "planning projet", "work breakdown structure", "wbs", "gantt", "critical path", "chemin critique", "retroplanning"]],
  // No "resource planning" (enterprise resource planning) or "capacity planning" (infrastructure).
  ["Workload planning", "Product & project", ["workload plan", "workload planning", "plan de charge", "plans de charge", "plan de charges"]],
  ["Earned value management", "Product & project", ["earned value", "earned value management", "valeur acquise"]],
  ["Steering committees", "Product & project", ["steering committee", "steering committees", "steerco", "copil", "copils", "comite de pilotage", "comites de pilotage", "coproj"]],
  ["RACI", "Product & project", ["raci"]],
  ["Vendor management", "Product & project", ["vendor management", "supplier management", "gestion des fournisseurs", "pilotage des fournisseurs", "gestion des prestataires", "pilotage des prestataires", "suivi des prestataires", "pilotage de prestataires"]],
  ["Risk management", "Product & project", ["risk management", "gestion des risques", "risk register", "registre des risques", "raid log", "management des risques"]],
  ["Change management", "Product & project", ["change management", "conduite du changement", "accompagnement du changement", "gestion du changement"]],
  ["Waterfall", "Product & project", ["waterfall", "cycle en v", "v-model", "methode en cascade"]],
  ["PMP", "Product & project", ["pmp", "pmbok", "project management professional"]],
  // No bare "capm": the capital asset pricing model in finance offers.
  ["CAPM (PMI)", "Product & project", ["capm certification", "certification capm", "capm certified", "certifie capm", "certifiee capm", "pmi capm", "pmi-capm", "capm (pmi)",
    "pmp/capm", "capm/pmp", "pmp / capm", "capm / pmp", "certified associate in project management"]],
  ["PMI-ACP", "Product & project", ["pmi-acp", "pmi acp", "agile certified practitioner"]],
  ["PRINCE2", "Product & project", ["prince2", "prince 2"]],
  ["PSM", "Product & project", ["psm i", "psm 1", "professional scrum master", "certified scrummaster", "csm certification"]],
  ["MS Project", "Tools", ["ms project", "microsoft project", "project online", "smartsheet"]],
  ["Trello", "Tools", ["trello", "asana", "monday.com", "clickup"]],
  // Security & compliance (GRC Analyst path "grc", 2026-11-19). No bare "pca" (principal component analysis), "pci",
  // "fair" or "archer": too common elsewhere.
  ["GRC", "Security & compliance", ["grc", "governance risk and compliance", "governance, risk and compliance", "governance, risk & compliance", "gouvernance risques et conformite", "gouvernance, risques et conformite"]],
  ["Information security", "Security & compliance", ["information security", "infosec", "cybersecurity", "cyber security", "cybersecurite", "securite de l'information", "securite des systemes d'information", "ssi"]],
  ["ISO 27001", "Security & compliance", ["iso 27001", "iso/iec 27001", "iso27001", "iso 27002", "isms", "smsi"]],
  ["ISO 27701", "Security & compliance", ["iso 27701", "iso/iec 27701", "iso27701"]],
  ["SecNumCloud", "Security & compliance", ["secnumcloud"]],
  ["HDS", "Security & compliance", ["hds", "hebergeur de donnees de sante", "hebergeurs de donnees de sante", "hebergement de donnees de sante"]],
  ["AI governance", "Security & compliance", ["ai governance", "gouvernance de l'ia", "gouvernance ia", "iso 42001", "iso/iec 42001", "ai act"]],
  ["Identity and access management", "Security & compliance", ["iam", "identity and access management", "identity & access management", "access review", "access reviews", "gestion des identites", "gestion des habilitations", "revue des habilitations", "revues des habilitations", "revue d'habilitations"]],
  ["NIST CSF", "Security & compliance", ["nist csf", "nist cybersecurity framework", "nist 800-53", "nist sp 800-53"]],
  ["IT risk management", "Security & compliance", ["it risk", "it risk management", "cyber risk", "risque cyber", "risques cyber", "risk assessment", "analyse de risques", "analyse des risques", "ebios", "ebios rm", "iso 27005", "iso/iec 27005", "iso 31000"]],
  ["EBIOS RM", "Security & compliance", ["ebios rm", "ebios risk manager", "ebios"]],
  ["Compliance", "Security & compliance", ["compliance", "regulatory compliance", "conformite reglementaire", "mise en conformite"]],
  ["GDPR", "Security & compliance", ["gdpr", "rgpd", "general data protection regulation", "data protection", "protection des donnees", "dpia", "aipd", "privacy impact assessment"]],
  ["NIS2", "Security & compliance", ["nis2", "nis 2", "nis directive", "directive nis"]],
  ["DORA", "Security & compliance", ["dora", "digital operational resilience act"]],
  ["SOC 2", "Security & compliance", ["soc 2", "soc2", "soc 2 type ii", "soc 1"]],
  ["PCI DSS", "Security & compliance", ["pci dss", "pci-dss", "pci compliance"]],
  ["Internal controls", "Security & compliance", ["internal controls", "internal control", "controle interne", "sox", "sarbanes-oxley", "itgc", "it general controls", "cobit"]],
  ["IT audit", "Security & compliance", ["it audit", "audit it", "audit si", "audit des systemes d'information", "internal audit", "audit interne", "security audit", "audit de securite"]],
  ["Security policies", "Security & compliance", ["security policy", "security policies", "information security policy", "politique de securite", "pssi"]],
  ["Third-party risk", "Security & compliance", ["third-party risk", "third party risk", "tprm", "vendor risk", "vendor risk management", "supplier risk", "risque fournisseurs", "evaluation des fournisseurs"]],
  ["Business continuity", "Security & compliance", ["business continuity", "continuite d'activite", "plan de continuite", "iso 22301", "bcp", "disaster recovery", "plan de reprise"]],
  ["Vulnerability management", "Security & compliance", ["vulnerability management", "gestion des vulnerabilites", "vulnerability scanning", "vulnerability assessment"]],
  ["Security awareness", "Security & compliance", ["security awareness", "sensibilisation a la securite", "sensibilisation cyber", "phishing simulation"]],
  ["CISA", "Security & compliance", ["cisa", "certified information systems auditor"]],
  ["CRISC", "Security & compliance", ["crisc"]],
  ["CISSP", "Security & compliance", ["cissp", "certified information systems security professional"]],
  ["CISM", "Security & compliance", ["cism", "certified information security manager"]],
  ["Security+", "Security & compliance", ["comptia security+", "security+"]],
  ["GRC tools", "Tools", ["servicenow grc", "servicenow irm", "rsa archer", "archer grc", "onetrust", "vanta", "drata", "metricstream"]],
  ["Jira", "Tools", ["jira"]],
  ["Confluence", "Tools", ["confluence"]],
  ["Figma", "Tools", ["figma"]],
  ["Visio", "Tools", ["visio"]],
  ["Miro", "Tools", ["miro"]],
  ["SAP", "Tools", ["sap"]],
  // Marketing (Digital Marketing path "mk", 2026-11-09)
  ["SEO", "Marketing", ["seo", "search engine optimization", "search engine optimisation", "referencement naturel"]],
  ["Google Ads", "Marketing", ["google ads", "google adwords", "adwords", "paid search", "sea", "referencement payant", "search ads"]],
  ["Paid social", "Marketing", ["paid social", "social ads", "meta ads", "facebook ads", "instagram ads", "linkedin ads", "tiktok ads"]],
  ["Social media marketing", "Marketing", ["social media marketing", "social media", "reseaux sociaux", "community management", "community manager"]],
  ["Content marketing", "Marketing", ["content marketing", "marketing de contenu", "content strategy", "strategie de contenu", "inbound marketing"]],
  ["Copywriting", "Marketing", ["copywriting", "redaction web", "ux writing"]],
  ["Email marketing", "Marketing", ["email marketing", "e-mail marketing", "emailing", "e-mailing", "newsletter", "newsletters"]],
  ["Marketing automation", "Marketing", ["marketing automation", "marketing hub", "marketo", "brevo", "sendinblue", "mailchimp", "salesforce marketing cloud", "klaviyo"]],
  ["CRM", "Marketing", ["crm", "customer relationship management", "gestion de la relation client", "hubspot", "pipedrive", "salesforce", "zoho crm", "dynamics crm", "dynamics 365 sales", "sellsy"]],
  ["Google Analytics", "Marketing", ["google analytics", "ga4", "universal analytics"]],
  ["Google Tag Manager", "Marketing", ["google tag manager", "tag management", "plan de taggage"]],
  ["Marketing analytics", "Marketing", ["marketing analytics", "web analytics", "digital analytics", "attribution", "marketing mix modeling", "mmm"]],
  ["Growth marketing", "Marketing", ["growth marketing", "growth hacking", "growth marketer", "acquisition marketing"]],
  ["Conversion rate optimization", "Marketing", ["conversion rate optimization", "conversion rate optimisation", "optimisation du taux de conversion", "landing page optimization"]],
  ["Market research", "Marketing", ["market research", "etude de marche", "etudes de marche", "etudes marketing", "charge d'etudes", "questionnaire design", "survey design", "panel"]],
  // Finance (Financial Analyst path "fa", 2026-11-17)
  ["Financial modeling", "Finance", ["financial modeling", "financial modelling", "financial model", "financial models", "modelisation financiere", "three-statement model", "3-statement model", "lbo model"]],
  ["Financial analysis", "Finance", ["financial analysis", "analyse financiere", "ratio analysis", "financial statement analysis", "credit analysis"]],
  ["Financial statements", "Finance", ["financial statements", "income statement", "balance sheet", "cash flow statement", "p&l", "profit and loss", "etats financiers", "compte de resultat", "tableau des flux de tresorerie"]],
  ["Accounting", "Finance", ["accounting", "comptabilite", "general ledger", "grand livre", "bookkeeping", "accruals"]],
  ["FP&A", "Finance", ["fp&a", "financial planning and analysis", "financial planning & analysis", "financial planning"]],
  ["Budgeting", "Finance", ["budgeting", "budget planning", "budget process", "elaboration budgetaire", "processus budgetaire", "budget management", "budget tracking", "suivi budgetaire", "gestion budgetaire", "suivi du budget", "gestion du budget"]],
  ["Forecasting", "Finance", ["forecasting", "financial forecasting", "rolling forecast", "rolling forecasts", "reforecast", "previsions financieres"]],
  ["Variance analysis", "Finance", ["variance analysis", "budget vs actual", "budget vs actuals", "actual vs budget", "analyse des ecarts"]],
  ["Financial reporting", "Finance", ["financial reporting", "reporting financier", "management reporting", "month-end close", "month end close", "cloture mensuelle"]],
  ["Management control", "Finance", ["management control", "controle de gestion", "controleur de gestion", "cost accounting", "comptabilite analytique", "controlling"]],
  ["Valuation", "Finance", ["valuation", "dcf", "discounted cash flow", "company valuation", "valorisation", "evaluation d'entreprise", "comparable companies"]],
  ["Corporate finance", "Finance", ["corporate finance", "finance d'entreprise", "m&a", "mergers and acquisitions", "wacc", "capital budgeting"]],
  ["IFRS", "Finance", ["ifrs", "us gaap", "gaap", "normes ifrs"]],
  ["EPM tools", "Finance", ["epm", "anaplan", "hyperion", "oracle epm", "tagetik", "adaptive insights", "workday adaptive planning", "pigment", "board international"]],
  // Sales (Sales path "sales", 2026-11-19). No bare "closing" (month-end close in finance) or "quota" alone.
  ["Sales prospecting", "Sales", ["prospecting", "prospection", "prospection commerciale", "lead generation", "generation de leads", "cold calling", "cold call", "cold calls", "cold emailing", "cold email", "cold emails", "teleprospection", "appels sortants", "phoning", "outbound sales"]],
  ["Business development", "Sales", ["business development", "developpement commercial", "business developer", "new business", "biz dev", "bizdev"]],
  ["Account management", "Sales", ["account management", "key account management", "key account manager", "gestion de comptes", "grands comptes", "comptes cles"]],
  ["Customer success", "Sales", ["customer success", "customer success manager", "fidelisation client", "retention client", "upsell", "upselling", "cross-sell", "cross-selling"]],
  ["Negotiation", "Sales", ["negotiation", "negotiating", "negociation", "negociations commerciales"]],
  ["Sales pipeline management", "Sales", ["pipeline management", "sales pipeline", "pipe commercial", "gestion du pipeline", "sales forecast", "sales forecasting", "previsions commerciales"]],
  ["B2B sales", "Sales", ["b2b sales", "vente b2b", "b2b", "btob", "business to business"]],
  ["SaaS sales", "Sales", ["saas sales", "vente saas", "software sales", "vente de logiciels"]],
  ["Solution selling", "Sales", ["solution selling", "consultative selling", "vente consultative", "value selling", "vente de solutions", "vente complexe"]],
  ["Sales methodologies", "Sales", ["meddic", "meddpicc", "bant", "spin selling", "challenger sale", "sandler"]],
  ["Sales engagement tools", "Sales", ["sales navigator", "linkedin sales navigator", "salesloft", "outreach.io", "lemlist", "apollo.io", "la growth machine", "gong.io", "modjo", "aircall", "ringover", "lusha", "kaspr", "zoominfo", "cognism", "dropcontact"]],
  ["Social selling", "Sales", ["social selling"]],
  ["Closing", "Sales", ["deal closing", "closing deals", "close deals", "closer", "conclure des ventes", "signature de contrats"]],
  ["Sales demos", "Sales", ["sales demo", "sales demos", "product demo", "product demos", "product demonstrations", "demo produit", "demos produit", "demonstration produit", "demonstrations produit", "demonstration commerciale", "demonstrations commerciales"]],
  ["Tender management", "Sales", ["tender management", "tenders", "call for tenders", "calls for tenders", "bid management", "rfp", "rfps", "request for proposal", "request for proposals", "appel d'offres", "appels d'offres", "appel d'offre", "appels d'offre"]],
  ["Sales targets", "Sales", ["sales targets", "sales quota", "quota attainment", "objectifs commerciaux", "objectifs de vente", "chiffre d'affaires objectif"]],
  ["Salesforce", "Tools", ["salesforce"]],
  ["HubSpot", "Tools", ["hubspot"]],
  ["Pipedrive", "Tools", ["pipedrive"]],
];

export const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[’`]/g, "'");
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Word boundaries that also respect +, # and . so "C#", ".net" and "node.js" work and "git" does not match "github".
const aliasRe = (aliases) =>
  new RegExp(`(?<![a-z0-9+#])(?:${aliases.map((a) => esc(norm(a))).sort((x, y) => y.length - x.length).join("|")})(?![a-z0-9+#]|\\.[a-z0-9])`, "g");

const withLabel = (name, aliases) => (SKILLS_FR[name] ? [...aliases, SKILLS_FR[name]] : aliases);
let compiled = SKILLS.map(([name, cat, aliases]) => ({ name, cat, re: aliasRe(withLabel(name, aliases)) }));
const known = new Set(SKILLS.flatMap(([name, , aliases]) => [norm(name), ...withLabel(name, aliases).map(norm)]));

// Adds path keywords from the database that the dictionary does not already cover.
export function addKeywords(names) {
  for (const n of names) {
    const k = norm(n);
    if (!k || known.has(k)) continue;
    known.add(k);
    compiled.push({ name: n, cat: "Path keywords", re: aliasRe([n]) });
  }
}

// Returns the skills found in a text, most mentioned first: [{ name, cat, count }].
export function extractSkills(text) {
  // French "tableau de bord" (dashboard) and "tableau croisé" (pivot table) are not the Tableau product.
  const t = norm(text).replace(/tableaux? de bord/g, "dashboard").replace(/tableaux? croises?( dynamiques?)?/g, "pivot tables");
  if (!t.trim()) return [];
  return compiled
    .map((s, i) => ({ name: s.name, cat: s.cat, count: (t.match(s.re) || []).length, i }))
    .filter((s) => s.count > 0)
    .sort((a, b) => b.count - a.count || a.i - b.i)
    .map(({ name, cat, count }) => ({ name, cat, count }));
}

// Must-have vs nice-to-have (ROADMAP 5.4, 2026-12-20). An offer often lists skills it only would like ("Kafka is a plus",
// "Nice to have:", "Idéalement", "serait un atout"). optionalSkills(text) returns the Set of skills the offer names ONLY
// in such parts; a skill also named anywhere else stays required. Two ways a part is optional:
// - a heading line ("Nice to have:", "Bonus", "Les plus :", "Atouts") opens a section that ends at the next heading
//   ending with ":" or a known section name (requirements, profile, missions, benefits…);
// - a sentence (or bullet) with a nice-to-have phrase, unless it also says required / must / indispensable.
// Conservative on purpose: a wrong "optional" would hide a real gap. Plain text only, no DOM (tested in the smoke tests).
export const NICE_WEIGHT = 0.5;
const NICE_RE = new RegExp([
  "nice[ -]to[ -]haves?", "\\bbonus\\b", "\\bpluses\\b", "\\bpreferred\\b", "\\bpreferably\\b", "\\bdesirable\\b",
  "\\bideally\\b", "\\bidealement\\b", "\\boptional\\b", "\\boptionnel(?:le)?s?\\b", "\\bsouhaitables?\\b",
  "\\bappreci(?:e|ee|es|ees|ated)\\b", "\\batouts?\\b", "\\ble petit plus\\b", "\\bles plus\\s*:", "^\\s*(?:les |le )?\\+\\s*:",
  "\\b(?:a|an|un|une) (?:(?:real|big|strong|great|definite|nice|vrai|gros|reel|veritable|serieux) )?(?:plus|advantage|avantage)\\b(?! de| d'| que)",
].join("|"));
const MUST_RE = /\b(?:required|requirements?|must|mandatory|essential|obligatoires?|indispensables?|exiges?|requis(?:es)?|imperati(?:f|fs|ve|ves))\b/;
const HEAD_RE = /^(?:requirements?|required|must[ -]haves?|qualifications?|(?:your |le |votre )?profil(?:e)?|competences?|skills|responsibilities|missions?|your role|votre role|le poste|description|who you are|about|a propos|what (?:we|you)|nous offrons|benefits|avantages|experience|tech stack|stack|environnement technique|vos missions|ce que)/;
const BULLET_RE = /^\s*(?:[-*•·▪◦–—]|\d+[.)])\s*/;

export function optionalSkills(text) {
  const lines = norm(text).split(/\r?\n/);
  let inNice = false;
  const nice = [], other = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const bullet = BULLET_RE.test(line), body = line.replace(BULLET_RE, "");
    const short = !bullet && body.length <= 60 && body.split(/\s+/).length <= 6 && !/[.!?]$/.test(body);
    const heading = short && (body.endsWith(":") || HEAD_RE.test(body) || NICE_RE.test(body));
    if (heading && NICE_RE.test(body) && !MUST_RE.test(body)) {
      inNice = true;
      // "Bonus: Kafka, Flink" on one line: what follows the colon is nice to have too.
      nice.push(body.slice(body.indexOf(":") + 1));
      continue;
    }
    if (heading && (body.endsWith(":") || HEAD_RE.test(body))) inNice = false;
    if (inNice) { nice.push(body); continue; }
    // Sentences: split at . ; ! ? and at inline bullets, keep "node.js" and "3.5" whole.
    for (const s of body.split(/(?<=[;!?]|\.(?![a-z0-9]))\s+|\s[•·|]\s/)) (NICE_RE.test(s) && !MUST_RE.test(s) ? nice : other).push(s);
  }
  const req = new Set(extractSkills(other.join("\n")).map((s) => s.name));
  return new Set(extractSkills(nice.join("\n")).map((s) => s.name).filter((n) => !req.has(n)));
}

// How well a CV covers the skills an offer asks for.
// required: skill names from the offer. cvNames: Set of skill names found in the CV.
// optional (Set, from optionalSkills): nice-to-have skills weigh NICE_WEIGHT in the score; missingMust / missingNice
// split the missing ones. Without it the score is the plain share of skills found, as before.
export function matchSkills(required, cvNames, optional = null) {
  const matched = required.filter((n) => cvNames.has(n));
  const missing = required.filter((n) => !cvNames.has(n));
  const isNice = (n) => !!optional?.has(n);
  const sum = (list) => list.reduce((a, n) => a + (isNice(n) ? NICE_WEIGHT : 1), 0);
  return { matched, missing, total: required.length, score: required.length ? Math.round((sum(matched) / sum(required)) * 100) : null,
    nice: required.filter(isNice), missingMust: missing.filter((n) => !isNice(n)), missingNice: missing.filter(isNice) };
}

// Text extraction from an uploaded CV (PDF or plain text). pdf.js is loaded only when needed.
const PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/pdf.min.mjs";
const PDFJS_WORKER = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/pdf.worker.min.mjs";

// The CV's own language, "fr" or "en", from its most common small words (CV maker review 2026-12-03, A7: sent with an AI
// rewrite so the CV keeps its language). Same rule as cvLanguage() in supabase/functions/cv-tailor/checks.mjs.
export function cvLanguage(text) {
  const FR = new Set(["le", "la", "les", "des", "du", "et", "pour", "avec", "dans", "sur", "une", "aux", "est", "par", "au", "ete", "mes", "nos"]);
  const EN = new Set(["the", "and", "of", "to", "for", "with", "on", "an", "is", "by", "at", "my", "our", "from", "as", "in"]);
  let fr = 0, en = 0;
  for (const w of String(text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().match(/[a-z0-9]+/g) || []) {
    if (FR.has(w)) fr++;
    if (EN.has(w)) en++;
  }
  return fr > en ? "fr" : "en";
}

// readCvFile(file) → { text, columns }: the CV's text, and columns = true when a page was laid out in columns (the CV
// score warns about it, atsscore.js). Every page is laid out by pdfLayout(); the words of the whole document help it
// decide whether a line-end hyphen belongs to the word ("appli-cation") or not ("post-trade").
export async function readCvFile(file) {
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  if (!isPdf) return { text: await file.text(), columns: false };
  const pdfjs = await import(PDFJS);
  pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const pages = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    pages.push({ items: (await page.getTextContent()).items, width: page.view[2] - page.view[0] });
  }
  const known = knownWords(pages.flatMap((pg) => pg.items.map((it) => it.str)).join(" "));
  const laid = pages.map((pg) => pdfLayout(pg.items, { width: pg.width, known }));
  return { text: laid.map((x) => x.text).join("\n"), columns: laid.some((x) => x.columns) };
}

// The text of one PDF page from its pdf.js items (CV maker review 2026-12-03: a two-column CV came out scrambled, with
// words split at line ends and no bullets; the scrambled text was what the AI rewrote and what was scored).
// pdfLayout(items, { width, known }) → { text, columns }; pdfPageText(items, opts) → text only.
// 1. Rows: items on the same baseline; a row is split into segments where there is a wide gap (a side column).
// 2. Columns: a vertical gutter that no segment crosses below the header band (down to the last crossing row in the top
//    40% of the page) and that has text on both sides on many rows.
//    Reading order: the header band (the rows at the top that cross the gutter: name, contact, a summary), then the main
//    column (the one with more text), then the side column; columns = true.
// 3. Lines into paragraphs: a line is joined to the one above when it continues it (it starts in lowercase, the line
//    above ends with a comma or a small word such as "and" / "et", or the line above is full and has no final
//    punctuation), never across a bullet, a heading, a wider vertical gap or a change of indent; so each bullet is one line.
// 4. Line-end hyphens (dehyphen): "appli-" + "cation" → "application", "es-" + "calations", "for-" + "wards" → joined; a
//    compound stays: "post-" + "trade" → "post-trade", "front-" + "office". When unsure, the hyphen is kept.
// 5. Bullets drawn as shapes (no bullet character on the page): an indented line that starts a new sentence gets "• ".
// Items: pdf.js text items (str, transform [a, b, c, d, x, y], width, height). Private-use glyphs (icon fonts) are spaces.
const BULLET_GLYPH = /^[•▪●◦‣■□▸►➢➤✓✔○·»*–—-]\s/;
const SMALL_WORD = /(,|;|:|\/|&|\(|\b(and|or|of|to|the|a|an|with|for|in|on|at|by|from|into|et|ou|de|des|du|la|le|les|à|au|aux|pour|avec|en|sur|par|dans|sans|un|une))$/i;
const KEEP_PREFIX = new Set(["post", "pre", "front", "back", "middle", "mid", "end", "real", "self", "co", "non", "multi", "cross", "full",
  "part", "high", "low", "e", "x", "sub", "inter", "anti", "semi", "on", "off", "long", "short", "cash", "well", "follow", "top", "check",
  "start", "set", "go", "in", "near", "know", "how", "day", "after", "sous", "auto", "micro", "macro", "quasi", "demi", "mi", "extra"]);
const SUFFIX = /^(cation|cations|lation|lations|ation|ations|tion|tions|sion|sions|ment|ments|ing|ings|ed|ness|ity|ities|ance|ances|ence|ences|ical|ically|ally|ary|ure|ures|wards|ward|able|ible|ive|ives|ous|ful|less|ize|ise|ized|ised|ist|ists|ism|age|ages|ant|ants|ent|ents|ers|ies|ly|ty|tique|tiques|teur|teurs|trice|isation|eur|euse|ique|iques)\b/i;
export const knownWords = (text) => new Set((String(text).toLowerCase().match(/[\p{L}][\p{L}'’-]*/gu) || []).filter((w) => !w.endsWith("-")));

// head + "-" at the end of a line, tail at the start of the next: the joined text, with or without the hyphen.
export function dehyphen(head, tail, known = new Set()) {
  const a = (head.match(/[\p{L}]+$/u) || [""])[0], b = (tail.match(/^[\p{L}]+/u) || [""])[0];
  const joined = `${head}${tail}`, kept = `${head}-${tail}`;
  if (!a || !b) return kept;
  const word = (a + b).toLowerCase();
  if (known.has(`${a}-${b}`.toLowerCase())) return kept; // written with a hyphen elsewhere in the CV
  if (known.has(word)) return joined; // written in one piece elsewhere
  if (/^\p{Lu}/u.test(b)) return kept; // "Front-" + "Office"
  if (KEEP_PREFIX.has(a.toLowerCase())) return kept; // "post-trade", "front-office", "end-of-day"
  if (SUFFIX.test(b)) return joined; // "appli-cation", "for-wards", "déploie-ment"
  if (a.length <= 3) return joined; // "es-calations", "pro-duction": not a word on its own
  return kept; // unsure: keep the hyphen
}

function rowsOf(items) {
  const parts = [];
  for (const it of items) {
    const str = String(it.str || "").replace(/[\uE000-\uF8FF]/g, " ");
    if (!str.trim()) continue;
    const [a, b, c, d, x, y] = it.transform || [1, 0, 0, 1, 0, 0];
    if (Math.abs(b) > Math.abs(a)) continue; // rotated text (a side label): not part of the reading flow
    parts.push({ str, x, y, w: it.width || str.length * 5, size: Math.hypot(c, d) || it.height || 10 });
  }
  parts.sort((p, q) => q.y - p.y || p.x - q.x);
  const rows = [];
  for (const p of parts) {
    const row = rows.find((r) => Math.abs(r.y - p.y) < p.size * 0.5);
    if (row) row.parts.push(p); else rows.push({ y: p.y, parts: [p] });
  }
  rows.sort((r, s) => s.y - r.y);
  // Segments: pieces of a row closer than a few spaces; a wide gap starts a new segment (another column).
  return rows.map((r) => {
    r.parts.sort((p, q) => p.x - q.x);
    const segs = [];
    for (const p of r.parts) {
      const last = segs[segs.length - 1];
      if (last && p.x - last.x1 < p.size * 2.5) {
        const gap = p.x - last.x1;
        last.text += (gap > p.size * 0.15 && !/\s$/.test(last.text) && !/^\s/.test(p.str) ? " " : "") + p.str;
        last.x1 = Math.max(last.x1, p.x + p.w);
      } else segs.push({ x0: p.x, x1: p.x + p.w, y: r.y, size: p.size, text: p.str });
    }
    segs.forEach((g) => { g.text = g.text.replace(/\s+/g, " ").trim(); });
    return { y: r.y, segs: segs.filter((g) => g.text) };
  }).filter((r) => r.segs.length);
}

// The gutter between two columns, or null: an x that no segment crosses below the header band, with text (not just a
// date) on both sides on at least 4 rows and a fifth of the rows each. The middle of the widest such band is kept.
const DATE_ONLY = /^[\d\s/.–—-]*(present|now|current|today|aujourd.?hui|en cours)?$/i;
function gutterOf(rows, width) {
  const right = width || Math.max(...rows.flatMap((r) => r.segs.map((g) => g.x1)));
  const cands = [];
  for (let x = Math.round(right * 0.2); x <= right * 0.8; x += 2) {
    const crossing = rows.map((r) => r.segs.some((g) => g.x0 < x - 1 && g.x1 > x + 1));
    // The header band: down to the last row in the top 40% of the page that crosses (a centred name may not cross).
    let top = 0;
    for (let i = 0; i < Math.floor(rows.length * 0.4); i++) if (crossing[i]) top = i + 1;
    // A short last line of the header (the end of a summary) is on one side only: it still belongs to the header when
    // the other column starts more than two lines lower.
    const sideOf = (r) => (r.segs.every((g) => g.x1 <= x) ? "L" : r.segs.every((g) => g.x0 >= x) ? "R" : "");
    while (top < rows.length) {
      const sd = sideOf(rows[top]), other = rows.slice(top + 1).find((r) => sideOf(r) && sideOf(r) !== sd);
      if (!sd || !other || rows[top].y - other.y <= rows[top].segs[0].size * 2.5) break;
      top++;
    }
    const body = rows.slice(top), cross = crossing.slice(top).filter(Boolean).length;
    const words = (g) => !DATE_ONLY.test(g.text);
    const l = body.filter((r) => r.segs.some((g) => g.x1 <= x && words(g))).length, rt = body.filter((r) => r.segs.some((g) => g.x0 >= x && words(g))).length;
    if (body.length < 8 || l < 4 || rt < 4 || l < body.length / 5 || rt < body.length / 5 || cross > Math.max(1, body.length * 0.04)) continue;
    cands.push({ x, top, cross });
  }
  if (!cands.length) return null;
  const least = Math.min(...cands.map((c) => c.cross)), good = cands.filter((c) => c.cross === least);
  const runs = [];
  for (const c of good) { const run = runs[runs.length - 1]; if (run && c.x - run[run.length - 1].x <= 2) run.push(c); else runs.push([c]); }
  const run = runs.sort((a, b) => b.length - a.length)[0];
  return run[Math.floor(run.length / 2)];
}

function paragraphs(lines, known) {
  if (!lines.length) return "";
  const left = Math.min(...lines.map((l) => l.x0));
  const ends = lines.map((l) => l.x1).sort((a, b) => a - b), right = ends[Math.floor(ends.length * 0.9)] || ends[ends.length - 1];
  const glyphs = lines.some((l) => BULLET_GLYPH.test(l.text));
  // Bullets drawn as shapes: their text starts a little right of the left edge (a centred name or a contact line far to
  // the right is not an indent), on at least two lines.
  const indents = lines.map((l) => Math.round(l.x0)).filter((x) => x > left + 4 && x <= left + 30);
  const top = indents.length ? Object.entries(indents.reduce((m, x) => ((m[x] = (m[x] || 0) + 1), m), {})).sort((a, b) => b[1] - a[1])[0] : null;
  const indent = top && top[1] >= 2 ? Number(top[0]) : null;
  const heading = (l) => l.text.length <= 40 && /\p{L}/u.test(l.text) && l.text === l.text.toUpperCase() && !/[.,;]$/.test(l.text);
  const out = [];
  let prev = null;
  for (const l of lines) {
    let cont = false;
    if (prev && !BULLET_GLYPH.test(l.text) && !heading(l) && !heading(prev) && prev.y - l.y <= prev.size * 1.8
      && l.x0 >= prev.x0 - 3 && l.x0 <= prev.x0 + (BULLET_GLYPH.test(prev.text) ? 20 : 8)) {
      cont = /^[\p{Ll}(&,;)]/u.test(l.text) || /\p{L}-$/u.test(prev.text) || SMALL_WORD.test(prev.text)
        || (prev.text.length >= 40 && prev.x1 >= right - (right - left) * 0.12 && !/[.!?]$/.test(prev.text)); // a full line (not a list item)
    }
    if (cont && out.length) {
      const last = out[out.length - 1];
      if (/\p{L}-$/u.test(last)) {
        const cut = last.slice(0, -1), tail = l.text;
        const head = cut.match(/[\p{L}]+$/u)?.[0] || "", rest = tail.slice((tail.match(/^[\p{L}]+/u)?.[0] || "").length);
        const tw = tail.match(/^[\p{L}]+/u)?.[0] || "";
        out[out.length - 1] = cut.slice(0, cut.length - head.length) + dehyphen(head, tw, known) + rest;
      } else out[out.length - 1] = `${last} ${l.text}`;
      // A joined line keeps the first line's place, and the new right end (so a full continuation joins the next too).
      prev = { ...prev, x1: l.x1, y: l.y, text: l.text };
      continue;
    }
    const shape = !glyphs && indent != null && Math.abs(l.x0 - indent) <= 2 && /^[\p{Lu}\d]/u.test(l.text) && !heading(l);
    out.push(shape ? `• ${l.text}` : l.text);
    prev = l;
  }
  return out.join("\n");
}

export function pdfLayout(items, { width = 0, known } = {}) {
  const rows = rowsOf(items);
  if (!rows.length) return { text: "", columns: false };
  const words = known || knownWords(rows.flatMap((r) => r.segs.map((g) => g.text)).join(" "));
  const g = gutterOf(rows, width);
  if (!g) return { text: paragraphs(rows.map((r) => ({ ...r.segs[0], x1: r.segs[r.segs.length - 1].x1, text: r.segs.map((x) => x.text).join(" ") })), words), columns: false };
  const header = rows.slice(0, g.top).map((r) => ({ ...r.segs[0], x1: r.segs[r.segs.length - 1].x1, text: r.segs.map((x) => x.text).join(" ") }));
  // Each row's pieces go to their column; pieces of one row in the same column are one line (a title and its dates).
  const cols = [[], []];
  for (const r of rows.slice(g.top)) {
    for (const k of [0, 1]) {
      const mine = r.segs.filter((s) => ((s.x0 + s.x1) / 2 < g.x ? 0 : 1) === k);
      if (mine.length) cols[k].push({ ...mine[0], x1: mine[mine.length - 1].x1, text: mine.map((s) => s.text).join(" ") });
    }
  }
  const size = (c) => c.reduce((n, s) => n + s.text.length, 0);
  const [main, side] = size(cols[0]) >= size(cols[1]) ? cols : [cols[1], cols[0]];
  const text = [paragraphs(header, words), paragraphs(main, words), paragraphs(side, words)].filter(Boolean).join("\n");
  return { text, columns: true };
}
export const pdfPageText = (items, opts) => pdfLayout(items, opts).text;
