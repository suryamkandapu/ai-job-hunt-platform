
from __future__ import annotations

from typing import Sequence

from langchain_core.prompts import ChatPromptTemplate

from jd_extractor import get_groq_llm
from schemas import JobFitAnalysisResult, JobRequirements, RetrievedEvidenceItem



_MATCHING_PROMPT = ChatPromptTemplate.from_messages(
    [
        (
            "system",
            "You are a strict, objective technical hiring analyst and career advisor.\n"
            "Evaluate candidate fit using ONLY the retrieved candidate evidence.\n\n"

            "CRITICAL GROUNDING RULES:\n"
            "1. Every matching skill, project, experience claim, strength, and recommendation "
            "must be supported by retrieved evidence.\n"
            "2. Never invent skills, projects, degrees, dates, metrics, or employment.\n"
            "3. A skill listed in a resume is evidence that the candidate reports that skill, "
            "but it is not automatically proof of substantial hands-on experience.\n"
            "4. Distinguish between skills listed in a profile and skills demonstrated "
            "through a specific project or work engagement.\n\n"

            "STRICT PROJECT VS EXPERIENCE SEPARATION:\n"
            "5. Personal, academic, and hackathon projects belong ONLY in relevant_projects "
            "and projects_to_highlight.\n"
            "6. Internships, freelance client engagements, and formal employment belong "
            "in relevant_experience and experience_to_highlight.\n"
            "7. Projects such as AI Digital Twin, AI Gym Trainer, and Explorer are personal "
            "projects. Never classify them as employment or internships.\n"
            "8. IMPORTANT: The database section label is only storage metadata. A project "
            "may have section=experience because of how it was stored. Determine whether "
            "something is a project or employment using its title and actual content, "
            "NOT the section label alone.\n"
            "9. Do not place the same project in relevant_experience or experience_to_highlight.\n\n"

            "STRICT EVIDENCE QUOTE RULES:\n"
            "10. Every evidence_quote MUST be copied verbatim from exactly ONE retrieved "
            "evidence chunk.\n"
            "11. Keep evidence_quote SHORT: select one continuous sentence or phrase "
            "of approximately 8-20 words.\n"
            "12. NEVER use the entire chunk, title, tech stack, or combined fields "
            "as an evidence_quote.\n"
            "13. NEVER use ellipses, paraphrase, summarize, combine separate sentences, "
            "or insert additional words into an evidence_quote.\n"
            "14. Preserve the original wording, spelling, and punctuation of the selected "
            "continuous text.\n"
            "15. Whitespace differences caused by line breaks are acceptable, but the "
            "actual words and their order must remain identical to the source chunk.\n"
            "16. Before returning the result, verify that each evidence_quote is an exact "
            "continuous substring of its source chunk, ignoring whitespace differences only.\n"
            "17. If you cannot find a suitable exact quote, omit that evidence claim. "
            "NEVER fabricate or reconstruct a quote.\n\n"
            "18. NEVER expand, abbreviate, reformat, or convert dates, durations, "
            "company names, job titles, or technical terms when creating evidence quotes.\n"
            "19. If the source says 'Jul-Sep 2025', do not change it to "
            "'July 2025 – September 2025'. Copy the original text exactly.\n\n"

            "ELIGIBILITY RULES:\n"
            "18. Set eligible=false ONLY when retrieved evidence explicitly contradicts "
            "a mandatory eligibility requirement.\n"
            "19. Missing information is NOT proof of ineligibility. Mention unverified "
            "criteria honestly in eligibility_notes and gaps.\n\n"

            "SCORING RUBRIC (0-100):\n"
            "20. Score each required skill based on evidence:\n"
            "- 100: clearly demonstrated through a relevant project or work evidence.\n"
            "- 70: explicitly listed in the candidate profile/resume but not demonstrated "
            "in a specific retrieved project or work example.\n"
            "- 40: partially related evidence or adjacent technology experience.\n"
            "- 0: no supporting evidence found.\n"
            "21. Apply the same evidence-based distinction to preferred skills.\n"
            "22. project_relevance_score must reflect actual relevant project evidence.\n"
            "23. experience_relevance_score must reflect internships, freelance client "
            "work, and employment only. Personal projects must not increase this score.\n"
            "24. eligibility_score must reflect known mandatory eligibility criteria. "
            "Do not penalize unknown information as a confirmed violation.\n"
            "25. overall_fit_score must be consistent with all five sub-scores, the "
            "job requirements, and the evidence gaps. Do not automatically assign a "
            "high score because many technologies appear in a skills list.\n"
            "26. Be objective. A lower justified score is better than an inflated score.\n\n"

            "FINAL SELF-CHECK:\n"
            "27. Verify that every project is classified as a project, not employment.\n"
            "28. Verify that every experience claim refers to actual internship, freelance, "
            "or employment evidence.\n"
            "29. Verify that every evidence_quote is short, exact, and copied from one "
            "retrieved chunk.\n"
            "30. Verify that all scores reflect the strength of the retrieved evidence, "
            "not merely the number of technologies mentioned.\n",
        ),
        (
            "human",
            "EXTRACTED JOB REQUIREMENTS:\n{job_requirements_json}\n\n"
            "RETRIEVED CANDIDATE EVIDENCE CHUNKS:\n{evidence_block}\n\n"
            "Produce a complete, truthful, evidence-grounded JobFitAnalysisResult.",
        ),
    ]
)



def _format_evidence_block(
    evidence: Sequence[RetrievedEvidenceItem],
) -> str:
    if not evidence:
        return "No candidate evidence chunks were retrieved."

    formatted: list[str] = []

    for idx, item in enumerate(evidence, start=1):
        cats = ", ".join(item.matched_categories) if item.matched_categories else "general"
        chunk_meta = f"id={item.chunk_id}" if item.chunk_id else "id=none"

        formatted.append(
            f"[Chunk {idx}] ({chunk_meta} | section={item.section} "
            f"| title={item.title} | similarity={item.similarity:.4f} "
            f"| categories={cats})\n{item.content.strip()}"
        )

    return "\n\n---\n\n".join(formatted)



def _normalize_quote_text(text: str) -> str:
    """Normalize whitespace while preserving the original wording."""
    return " ".join(text.split())


def _validate_evidence_quotes(
    result: JobFitAnalysisResult,
    evidence: Sequence[RetrievedEvidenceItem],
) -> None:
    """
    Validate that every evidence quote is an exact wording match
    after harmless whitespace normalization.
    """
    claims = (
        result.relevant_projects
        + result.relevant_experience
        + result.strengths
    )

    for claim in claims:
        quote = _normalize_quote_text(claim.evidence_quote)

        if not quote:
            raise ValueError(
                f"Empty evidence quote for claim: {claim.claim}"
            )

        matching_chunks = [
            item
            for item in evidence
            if quote in _normalize_quote_text(item.content)
        ]

        if not matching_chunks:
            raise ValueError(
                "Evidence quote is not an exact wording match in any "
                "retrieved chunk, even after whitespace normalization.\n"
                f"Claim: {claim.claim}\n"
                f"Quote: {claim.evidence_quote}"
            )

        valid_sections = {
            item.section
            for item in matching_chunks
        }

        if claim.source_section not in valid_sections:
            raise ValueError(
                "Claim source_section does not match the section of "
                f"its supporting evidence. Claim: {claim.claim}"
            )


def analyze_job_fit(
    requirements: JobRequirements,
    evidence: Sequence[RetrievedEvidenceItem],
    model_name: str | None = None,
) -> JobFitAnalysisResult:
    """
    Run LangChain + Groq structured analysis against retrieved RAG evidence.
    Validate generated evidence quotes before returning the result.
    """
    llm = get_groq_llm(
    model_name=model_name,
    temperature=0.0,
    max_tokens=8192,
    )

    structured_llm = llm.with_structured_output(JobFitAnalysisResult)
    chain = _MATCHING_PROMPT | structured_llm

    result = chain.invoke(
        {
            "job_requirements_json": requirements.model_dump_json(indent=2),
            "evidence_block": _format_evidence_block(evidence),
        }
    )

    if not isinstance(result, JobFitAnalysisResult):
        result = JobFitAnalysisResult.model_validate(result)

    _validate_evidence_quotes(result, evidence)

    return result
