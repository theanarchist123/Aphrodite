from __future__ import annotations

import re
from typing import Any

WELL_KNOWN_DOMAINS: list[str] = [
    "google.com",
    "microsoft.com",
    "amazon.com",
    "meta.com",
    "apple.com",
    "netflix.com",
    "stripe.com",
    "atlassian.com",
    "shopify.com",
    "adobe.com",
    "salesforce.com",
    "oracle.com",
    "ibm.com",
    "uber.com",
    "airbnb.com",
    "infosys.com",
    "tcs.com",
    "wipro.com",
    "hcltech.com",
    "techmahindra.com",
    "accenture.com",
    "cognizant.com",
    "capgemini.com",
    "flipkart.com",
    "razorpay.com",
    "swiggy.com",
    "zomato.com",
    "zoho.com",
    "freshworks.com",
    "phonepe.com",
    "paytm.com",
    "cred.club",
    "meesho.com",
    "postman.com",
    "browserstack.com",
    "cloudflare.com",
    "datadoghq.com",
    "snowflake.com",
    "openai.com",
    "anthropic.com",
]

HOMOGLYPH_MAP = str.maketrans(
    {
        "0": "o",
        "1": "i",
        "3": "e",
        "4": "a",
        "5": "s",
        "7": "t",
        "@": "a",
        "а": "a",
        "е": "e",
        "о": "o",
        "р": "p",
        "с": "c",
        "х": "x",
        "і": "i",
    }
)


def _levenshtein(a: str, b: str) -> int:
    if a == b:
        return 0
    if not a:
        return len(b)
    if not b:
        return len(a)
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        curr = [i]
        for j, cb in enumerate(b, 1):
            cost = 0 if ca == cb else 1
            curr.append(min(curr[-1] + 1, prev[j] + 1, prev[j - 1] + cost))
        prev = curr
    return prev[-1]


def check_lookalike_domain(domain: str) -> str | None:
    """Detect lookalike or confusable domains close to well-known employers."""
    clean = domain.strip().lower()
    if not clean or clean in WELL_KNOWN_DOMAINS:
        return None
    norm = clean.translate(HOMOGLYPH_MAP).replace("rn", "m")
    host_stem = norm.split(".")[0]
    cleaned_stem = re.sub(r"[-_](careers|jobs|hiring|hr|talent|team|india|tech)$", "", host_stem)

    for known in WELL_KNOWN_DOMAINS:
        known_stem = known.split(".")[0]
        if clean.endswith("." + known):
            continue
        if cleaned_stem == known_stem:
            return f"Lookalike domain notice: this is not {known}."
        if _levenshtein(host_stem, known_stem) <= 2 or _levenshtein(cleaned_stem, known_stem) <= 1:
            return f"Lookalike domain notice: this domain resembles {known}, not {known}."
    return None


ROLE_TEMPLATES: list[dict[str, Any]] = [
    {
        "id": "tpl_backend",
        "title": "Backend Engineer",
        "team": "Core Engineering",
        "location_policy": "Remote",
        "target_days_per_stage": 4,
        "requirements": [
            {
                "id": "req_1",
                "text": "Designing and debugging production REST APIs and background workers",
            },
            {"id": "req_2", "text": "Relational schema modeling, indexing, and safe migrations"},
            {
                "id": "req_3",
                "text": "Writing verifiable automated tests and handling failure modes",
            },
        ],
        "recipe": {
            "steps": [
                {
                    "id": "step_room",
                    "name": "Proof Room",
                    "blocks": [
                        {
                            "id": "blk_anchor",
                            "type": "identity_anchor",
                            "label": "Identity anchor (Masked Aadhaar or PAN + selfie)",
                            "proof": "identity",
                            "minutes": 4,
                            "strength": "strict",
                        },
                        {
                            "id": "blk_pres",
                            "type": "presence_phrase",
                            "label": "Live spoken phrase & head turn",
                            "proof": "presence",
                            "minutes": 3,
                            "strength": "standard",
                        },
                        {
                            "id": "blk_screen",
                            "type": "screening_question",
                            "label": "Recorded backend architecture explanation",
                            "proof": "ability",
                            "minutes": 7,
                            "strength": "standard",
                            "prompt": (
                                "Walk through a production bottleneck you diagnosed and fixed."
                            ),
                        },
                    ],
                },
                {
                    "id": "step_r1",
                    "name": "Round 1 Technical",
                    "blocks": [
                        {
                            "id": "blk_int1",
                            "type": "live_interview",
                            "label": "Live systems interview + Depth Ladder",
                            "proof": "ability",
                            "minutes": 45,
                            "strength": "strict",
                        }
                    ],
                },
                {
                    "id": "step_d1",
                    "name": "Day One",
                    "blocks": [
                        {
                            "id": "blk_d1",
                            "type": "day_one_check",
                            "label": "Day One handover confirmation",
                            "proof": "handover",
                            "minutes": 2,
                            "strength": "strict",
                        }
                    ],
                },
            ]
        },
    },
    {
        "id": "tpl_frontend",
        "title": "Frontend Engineer",
        "team": "Product Engineering",
        "location_policy": "Remote",
        "target_days_per_stage": 4,
        "requirements": [
            {"id": "req_fe1", "text": "Accessible React/TypeScript UI state architecture"},
            {"id": "req_fe2", "text": "Responsive layout craft and browser debugging"},
        ],
        "recipe": {
            "steps": [
                {
                    "id": "step_room",
                    "name": "Proof Room",
                    "blocks": [
                        {
                            "id": "blk_anchor",
                            "type": "identity_anchor",
                            "label": "Identity anchor (Masked Aadhaar or PAN + selfie)",
                            "proof": "identity",
                            "minutes": 4,
                            "strength": "standard",
                        },
                        {
                            "id": "blk_pres",
                            "type": "presence_headturn",
                            "label": "Live phrase & head turn",
                            "proof": "presence",
                            "minutes": 3,
                            "strength": "standard",
                        },
                        {
                            "id": "blk_ws",
                            "type": "work_sample",
                            "label": "Short UI walkthrough recording",
                            "proof": "ability",
                            "minutes": 8,
                            "strength": "standard",
                        },
                    ],
                }
            ]
        },
    },
    {
        "id": "tpl_data",
        "title": "Data Analyst",
        "team": "Analytics",
        "location_policy": "Hybrid",
        "target_days_per_stage": 5,
        "requirements": [
            {"id": "req_da1", "text": "SQL query optimization & metric integrity validation"},
            {"id": "req_da2", "text": "Communicating uncertainty clearly to stakeholders"},
        ],
        "recipe": {
            "steps": [
                {
                    "id": "step_room",
                    "name": "Proof Room",
                    "blocks": [
                        {
                            "id": "blk_anchor",
                            "type": "identity_anchor",
                            "label": "Identity anchor",
                            "proof": "identity",
                            "minutes": 4,
                            "strength": "standard",
                        },
                        {
                            "id": "blk_screen",
                            "type": "screening_question",
                            "label": "Metric anomaly explanation clip",
                            "proof": "ability",
                            "minutes": 6,
                            "strength": "standard",
                        },
                    ],
                }
            ]
        },
    },
    {
        "id": "tpl_designer",
        "title": "Product Designer",
        "team": "Design",
        "location_policy": "Remote",
        "target_days_per_stage": 5,
        "requirements": [
            {"id": "req_pd1", "text": "Component accessibility & systematic visual hierarchy"},
            {"id": "req_pd2", "text": "Iterative user research & edge-case workflow design"},
        ],
        "recipe": {
            "steps": [
                {
                    "id": "step_room",
                    "name": "Proof Room",
                    "blocks": [
                        {
                            "id": "blk_anchor",
                            "type": "identity_anchor",
                            "label": "Identity anchor",
                            "proof": "identity",
                            "minutes": 4,
                            "strength": "standard",
                        },
                        {
                            "id": "blk_ws",
                            "type": "work_sample",
                            "label": "Portfolio case study walkthrough",
                            "proof": "ability",
                            "minutes": 8,
                            "strength": "standard",
                        },
                    ],
                }
            ]
        },
    },
    {
        "id": "tpl_support",
        "title": "Support Engineer",
        "team": "Customer Reliability",
        "location_policy": "Remote",
        "target_days_per_stage": 3,
        "requirements": [
            {"id": "req_sup1", "text": "Calm customer triage & root-cause isolation from logs"},
            {"id": "req_sup2", "text": "Clear written incident & reproduction communication"},
        ],
        "recipe": {
            "steps": [
                {
                    "id": "step_room",
                    "name": "Proof Room",
                    "blocks": [
                        {
                            "id": "blk_anchor",
                            "type": "identity_anchor",
                            "label": "Identity anchor",
                            "proof": "identity",
                            "minutes": 4,
                            "strength": "standard",
                        },
                        {
                            "id": "blk_pres",
                            "type": "presence_phrase",
                            "label": "Spoken phrase & presence check",
                            "proof": "presence",
                            "minutes": 3,
                            "strength": "standard",
                        },
                        {
                            "id": "blk_screen",
                            "type": "screening_question",
                            "label": "Escalation triage explanation",
                            "proof": "ability",
                            "minutes": 5,
                            "strength": "light",
                        },
                    ],
                }
            ]
        },
    },
]
