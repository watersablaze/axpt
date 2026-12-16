// Editorial text transcribed from the frozen P24 master.
export const edition04 = {
  path: "/french-ward/profile/edition-04",
  resource: { scope: "PROFILE_VIEW", resourceReference: "FW-PROFILE-2026-001", resourceVersion: 4 },
  standing: "PROSPECTIVE",
} as const;

type Block =
  | { kind: "p" | "h3" | "h4"; text: string }
  | { kind: "ul" | "ol" | "dl" | "mineral-register"; items: readonly string[] };

export type ProfileDomain = {
  id: string;
  title: string;
  subjects: readonly { id: string; title: string; blocks: readonly Block[] }[];
};

export const domains: readonly ProfileDomain[] = [
  {
    "id": "source",
    "title": "Source Authority",
    "subjects": [
      {
        "id": "source-focus-1",
        "title": "Origin",
        "blocks": [
          {
            "kind": "h3",
            "text": "Origin"
          },
          {
            "kind": "p",
            "text": "The identity, knowledge, interests and governing conditions of originating communities and institutions remain integral to the commerce arising from them."
          }
        ]
      },
      {
        "id": "source-focus-2",
        "title": "Entrusted Standing",
        "blocks": [
          {
            "kind": "h3",
            "text": "Entrusted Standing"
          },
          {
            "kind": "p",
            "text": "Authority carries responsibility."
          },
          {
            "kind": "p",
            "text": "French-Ward exercises its appointed responsibilities through established relationships and governing instruments, preserving the distinction between originating authority and its representation."
          }
        ]
      },
      {
        "id": "source-focus-3",
        "title": "Economic Agency",
        "blocks": [
          {
            "kind": "h3",
            "text": "Economic Agency"
          },
          {
            "kind": "p",
            "text": "Our undertaking seeks to strengthen the capacity of originating institutions to determine their own economic direction."
          }
        ]
      },
      {
        "id": "source-focus-4",
        "title": "Continuity",
        "blocks": [
          {
            "kind": "h3",
            "text": "Continuity"
          },
          {
            "kind": "p",
            "text": "Trust acquires substance through commitments established, records preserved and responsibilities honored."
          }
        ]
      }
    ]
  },
  {
    "id": "leadership",
    "title": "Leadership",
    "subjects": [
      {
        "id": "leadership-focus-1",
        "title": "Jamal J. Ward",
        "blocks": [
          {
            "kind": "p",
            "text": "Institutional Direction & Stewardship"
          },
          {
            "kind": "h4",
            "text": "Jamal J. Ward"
          },
          {
            "kind": "p",
            "text": "Chief Strategic Officer"
          },
          {
            "kind": "p",
            "text": "Institutional Direction & Strategic Development"
          },
          {
            "kind": "p",
            "text": "Guides institutional direction, commercial relationships and strategic development, aligning economic opportunity with the enduring purpose of French-Ward."
          }
        ]
      },
      {
        "id": "leadership-focus-2",
        "title": "Bobby French",
        "blocks": [
          {
            "kind": "p",
            "text": "Institutional Direction & Stewardship"
          },
          {
            "kind": "h4",
            "text": "Bobby French"
          },
          {
            "kind": "p",
            "text": "Chief Logistics Officer"
          },
          {
            "kind": "p",
            "text": "Operational Stewardship & Source Relations"
          },
          {
            "kind": "p",
            "text": "Directs source-side engagement, field coordination and the logistical preparation necessary to bring commercial commitments into responsible performance."
          }
        ]
      },
      {
        "id": "leadership-focus-3",
        "title": "Lawrence R. Williams",
        "blocks": [
          {
            "kind": "p",
            "text": "Institutional Direction & Stewardship"
          },
          {
            "kind": "h4",
            "text": "Lawrence R. Williams"
          },
          {
            "kind": "p",
            "text": "Chief Fiduciary & Authorized Escrow Attorney"
          },
          {
            "kind": "p",
            "text": "Fiduciary Integrity & Legal Coordination"
          },
          {
            "kind": "p",
            "text": "Provides fiduciary and legal coordination, authorized escrow arrangements and documentary safeguards within the scope of applicable engagements."
          }
        ]
      },
      {
        "id": "leadership-focus-4",
        "title": "The Institutional Fabric",
        "blocks": [
          {
            "kind": "p",
            "text": "Architecture & Administration"
          },
          {
            "kind": "h4",
            "text": "The Institutional Fabric"
          },
          {
            "kind": "p",
            "text": "The architecture through which institutional purpose acquires functional expression."
          },
          {
            "kind": "p",
            "text": "French-Ward’s institutional infrastructure connects administrative intelligence, systems design, documentary custody and operational coordination, establishing continuity between direction and execution."
          },
          {
            "kind": "ul",
            "items": [
              "Institutional Composition",
              "Systems Architecture",
              "Digital Administration",
              "Documentary Continuity"
            ]
          }
        ]
      }
    ]
  },
  {
    "id": "ethos",
    "title": "Premise & Ethos",
    "subjects": [
      {
        "id": "ethos-focus-1",
        "title": "A Continuation of Responsibility",
        "blocks": [
          {
            "kind": "p",
            "text": "01 / Continuation"
          },
          {
            "kind": "h3",
            "text": "A Continuation of Responsibility"
          },
          {
            "kind": "p",
            "text": "Our undertaking continues a journey that precedes our institutional formation."
          },
          {
            "kind": "p",
            "text": "Rooted in perseverance, ancestral continuity and enduring connections across the Americas and Africa, we approach commerce as a field of responsibility extending across generations."
          }
        ]
      },
      {
        "id": "ethos-focus-2",
        "title": "Honorable Duty",
        "blocks": [
          {
            "kind": "p",
            "text": "02 / Duty"
          },
          {
            "kind": "h3",
            "text": "Honorable Duty"
          },
          {
            "kind": "p",
            "text": "The pursuit of economic opportunity carries a responsibility toward the people, communities and environments from which it arises."
          },
          {
            "kind": "p",
            "text": "We regard commerce as a means of strengthening what already exists, restoring what has been diminished and cultivating conditions through which life and opportunity may continue."
          },
          {
            "kind": "p",
            "text": "The regenerative intelligence of the Earth informs this purpose."
          },
          {
            "kind": "p",
            "text": "Discernment, diligence and accountable conduct govern our practice."
          }
        ]
      },
      {
        "id": "ethos-focus-3",
        "title": "The Awakening Bridge",
        "blocks": [
          {
            "kind": "p",
            "text": "03 / The Bridge"
          },
          {
            "kind": "h3",
            "text": "The Awakening Bridge"
          },
          {
            "kind": "p",
            "text": "Communities and nations rich in resources do not always possess equal influence over their commercialization or the wealth they generate."
          },
          {
            "kind": "p",
            "text": "French-Ward works to strengthen the relationship between originating institutions and international commerce through knowledge, representation, infrastructure and strategic cooperation."
          },
          {
            "kind": "p",
            "text": "Across the Americas and Africa, we seek to cultivate relationships that advance mutual prosperity while preserving the sovereignty and independent direction of those with whom we stand."
          }
        ]
      },
      {
        "id": "ethos-focus-4",
        "title": "The Cultivation of Wealth",
        "blocks": [
          {
            "kind": "p",
            "text": "04 / Wealth"
          },
          {
            "kind": "h3",
            "text": "The Cultivation of Wealth"
          },
          {
            "kind": "p",
            "text": "Wealth is a capacity to be understood, preserved, cultivated and responsibly directed."
          },
          {
            "kind": "p",
            "text": "Its cultivation requires knowledge, discernment and the development of mechanisms through which accumulated value may become productive opportunity."
          },
          {
            "kind": "p",
            "text": "We seek to strengthen the capacity of individuals, families and institutions to participate meaningfully in economic life and direct resources toward enduring purpose."
          },
          {
            "kind": "p",
            "text": "Prosperity concerns not only what is accumulated, but what is enabled, nourished and brought into existence."
          }
        ]
      },
      {
        "id": "ethos-focus-5",
        "title": "The Line We Hold",
        "blocks": [
          {
            "kind": "p",
            "text": "05 / Integrity"
          },
          {
            "kind": "h3",
            "text": "The Line We Hold"
          },
          {
            "kind": "p",
            "text": "Our language must remain faithful. Our commitments attributable. Our relationships accountable. Our purpose steadfast."
          },
          {
            "kind": "p",
            "text": "Our methods may evolve. Our governing responsibilities must endure."
          }
        ]
      }
    ]
  },
  {
    "id": "relations",
    "title": "Commercial Relations",
    "subjects": [
      {
        "id": "relations-focus-1",
        "title": "Coopérative de Bafoula",
        "blocks": [
          {
            "kind": "p",
            "text": "Republic of Mali"
          },
          {
            "kind": "h3",
            "text": "Coopérative de Bafoula"
          },
          {
            "kind": "p",
            "text": "Source Authority · Custodianship · Ethical Commercialization"
          },
          {
            "kind": "p",
            "text": "Through its established custodial and commercial arrangements with Coopérative de Bafoula, French-Ward serves as an authorized reseller and international commercial coordination channel for applicable engagements."
          },
          {
            "kind": "p",
            "text": "The relationship preserves originating interests and cultivates responsible pathways for the cooperative’s participation in international commerce, consistent with its governing instruments and applicable requirements."
          }
        ]
      },
      {
        "id": "relations-focus-2",
        "title": "Komaas Network",
        "blocks": [
          {
            "kind": "p",
            "text": "Southern Africa"
          },
          {
            "kind": "h3",
            "text": "Komaas Network"
          },
          {
            "kind": "p",
            "text": "Strategic Partnership · Institutional Development · Economic Cooperation"
          },
          {
            "kind": "p",
            "text": "Through its partnership with the Komaas Group of Companies, under the leadership of King Komana, French-Ward participates in a developing network of institutional relationships."
          },
          {
            "kind": "p",
            "text": "The partnership brings regional knowledge and international commercial perspectives into cooperation across project development, institutional infrastructure and investment coordination."
          },
          {
            "kind": "p",
            "text": "Participating institutions retain their independent standing and defined responsibilities."
          }
        ]
      }
    ]
  },
  {
    "id": "presence",
    "title": "Commercial Presence",
    "subjects": [
      {
        "id": "practice-panel-1",
        "title": "Ethical Commercialization",
        "blocks": [
          {
            "kind": "p",
            "text": "01 / Established practice"
          },
          {
            "kind": "h3",
            "text": "Ethical Commercialization"
          },
          {
            "kind": "p",
            "text": "Precious-metal and commodity commerce, authorized resale, transaction administration, logistical coordination and settlement preparation through established relationships and applicable commercial frameworks."
          }
        ]
      },
      {
        "id": "practice-panel-2",
        "title": "Strategic Representation",
        "blocks": [
          {
            "kind": "p",
            "text": "02 / Established practice"
          },
          {
            "kind": "h3",
            "text": "Strategic Representation"
          },
          {
            "kind": "p",
            "text": "Institutional engagement, accountable representation and commercial coordination connecting originating communities, commercial institutions and development partners."
          }
        ]
      },
      {
        "id": "practice-panel-3",
        "title": "Institutional Infrastructure",
        "blocks": [
          {
            "kind": "p",
            "text": "03 / Established & developing"
          },
          {
            "kind": "h3",
            "text": "Institutional Infrastructure"
          },
          {
            "kind": "p",
            "text": "Through its administrative practice and utilization of AXPT, French-Ward establishes digital environments supporting institutional identity, secure correspondence, documentary continuity and governed access."
          },
          {
            "kind": "p",
            "text": "Our continuing development seeks to strengthen the administrative capacity of partner institutions."
          }
        ]
      },
      {
        "id": "practice-panel-4",
        "title": "Treasury & Economic Development",
        "blocks": [
          {
            "kind": "p",
            "text": "04 / Developing direction"
          },
          {
            "kind": "h3",
            "text": "Treasury & Economic Development"
          },
          {
            "kind": "p",
            "text": "The development of disciplined mechanisms for preserving, allocating and responsibly deploying institutional resources."
          },
          {
            "kind": "p",
            "text": "Our longer-term direction encompasses financial knowledge, accessible asset acquisition, purposeful capital formation and emerging economic technologies."
          }
        ]
      },
      {
        "id": "practice-panel-5",
        "title": "Regenerative Initiatives",
        "blocks": [
          {
            "kind": "p",
            "text": "05 / Prospective direction"
          },
          {
            "kind": "h3",
            "text": "Regenerative Initiatives"
          },
          {
            "kind": "p",
            "text": "The prospective cultivation of creative and productive economies, community development, responsible land stewardship and technological innovation."
          },
          {
            "kind": "p",
            "text": "We seek to translate realized economic value into enduring capacity and opportunity."
          }
        ]
      },
      {
        "id": "mineral-portfolio",
        "title": "Mineral Portfolio",
        "blocks": [
          { "kind": "h3", "text": "Mineral Portfolio" },
          { "kind": "p", "text": "French-Ward's commercial field encompasses precious metals, gemstones, industrial minerals and strategic mineral resources." },
          { "kind": "mineral-register", "items": ["Gold", "Diamonds", "Coal", "Chrome", "Lithium", "Rare Earth Minerals"] },
          { "kind": "p", "text": "Our engagement is grounded in institutional relationships, respect for source authority and the responsible coordination of international commercialization." }
        ]
      }
    ]
  },
  {
    "id": "verification",
    "title": "Verification & Identity",
    "subjects": [
      {
        "id": "verify-panel-1",
        "title": "Institutional Identity",
        "blocks": [
          {
            "kind": "p",
            "text": "01 / Institutional examination"
          },
          {
            "kind": "h3",
            "text": "Institutional Identity"
          },
          {
            "kind": "p",
            "text": "French-Ward, Inc. is constituted as a corporation within the State of Florida, United States of America."
          },
          {
            "kind": "h4",
            "text": "Corporate coordinates"
          },
          {
            "kind": "dl",
            "items": [
              "Legal name",
              "French-Ward, Inc.",
              "Jurisdiction",
              "State of Florida · United States of America",
              "Legal constitution",
              "Corporation",
              "Corporate registration",
              "P24000056039",
              "Institutional address",
              "4701 Old Canoe Creek Road #700641, St. Cloud, FL 34769, USA",
              "Institutional classification",
              "International Trade & Commercial Operations",
              "Digital institutional environment",
              "AXPT"
            ]
          }
        ]
      },
      {
        "id": "verify-panel-2",
        "title": "Institutional Authority",
        "blocks": [
          {
            "kind": "p",
            "text": "02 / Institutional examination"
          },
          {
            "kind": "h3",
            "text": "Institutional Authority"
          },
          {
            "kind": "p",
            "text": "Our responsibilities remain attributable to applicable appointments, governing instruments and defined commercial engagements."
          },
          {
            "kind": "p",
            "text": "Institutional representation, custodial responsibility and authority to perform a specific undertaking remain distinct."
          }
        ]
      },
      {
        "id": "verify-panel-3",
        "title": "Documentary Integrity",
        "blocks": [
          {
            "kind": "p",
            "text": "03 / Institutional examination"
          },
          {
            "kind": "h3",
            "text": "Documentary Integrity"
          },
          {
            "kind": "p",
            "text": "Through AXPT, French-Ward utilizes environments designed to support identifiable publication editions, controlled disclosure and documentary continuity."
          },
          {
            "kind": "p",
            "text": "Examination of a record does not itself confer commercial authority or appointment."
          }
        ]
      }
    ]
  },
  {
    "id": "desk",
    "title": "Document Desk",
    "subjects": []
  }
];
