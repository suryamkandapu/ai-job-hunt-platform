from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field


class JobRequirements(BaseModel):
    job_title: str = Field(
        default="Unknown",
        description="Extracted job title from the job description, or 'Unknown' if not stated.",
    )
    company: str = Field(
        default="Unknown",
        description="Extracted company name from the job description, or 'Unknown' if not stated.",
    )
    required_technical_skills: list[str] = Field(
        default_factory=list,
        description="Mandatory or core technical skills explicitly required by the JD.",
    )
    preferred_technical_skills: list[str] = Field(
        default_factory=list,
        description="Nice-to-have, bonus, or preferred technical skills mentioned in the JD.",
    )
    programming_languages: list[str] = Field(
        default_factory=list,
        description="Programming or query languages mentioned in the JD (e.g., Python, TypeScript, SQL).",
    )
    frameworks_and_tools: list[str] = Field(
        default_factory=list,
        description="Frameworks, libraries, cloud services, databases, and developer tools mentioned in the JD.",
    )
    required_experience: str = Field(
        default="Not specified",
        description="Required years or type of experience stated in the JD (e.g., '0-1 years / Final-year B.Tech student', '2+ years').",
    )
    educational_requirements: str = Field(
        default="Not specified",
        description="Degree, specialization, graduation batch, or CGPA requirements stated in the JD.",
    )
    responsibilities: list[str] = Field(
        default_factory=list,
        description="Key day-to-day responsibilities and deliverables listed in the JD.",
    )
    eligibility_criteria: list[str] = Field(
        default_factory=list,
        description="Explicit eligibility rules or constraints (graduation year, full-time/intern availability, location, work authorization).",
    )


class FocusedRetrievalQuery(BaseModel):
    category: Literal["technical_skills", "projects", "experience", "education_eligibility"]
    query_text: str
    section_filter: str | None = None


class RetrievedEvidenceItem(BaseModel):
    chunk_id: str | None = None
    section: str
    title: str
    content: str
    similarity: float
    matched_categories: list[str] = Field(default_factory=list)


class ScoreBreakdown(BaseModel):
    required_skills_score: int = Field(ge=0, le=100, description="0-100 score for mandatory skill coverage.")
    preferred_skills_score: int = Field(ge=0, le=100, description="0-100 score for preferred/bonus skill coverage.")
    project_relevance_score: int = Field(ge=0, le=100, description="0-100 score for relevant hands-on projects.")
    experience_relevance_score: int = Field(ge=0, le=100, description="0-100 score for relevant internships/work experience.")
    eligibility_score: int = Field(ge=0, le=100, description="0-100 score for degree, graduation year, and eligibility alignment.")


class EvidenceClaim(BaseModel):
    claim: str = Field(description="Specific matching skill, project, experience, or eligibility finding.")
    evidence_quote: str = Field(description="Direct factual support from the retrieved candidate chunks.")
    source_section: str = Field(description="Section of the supporting chunk (e.g., skills, projects, resume_text, education).")


class ResumeRecommendations(BaseModel):
    projects_to_highlight: list[str] = Field(
        default_factory=list,
        description="Verified candidate projects from retrieved chunks that should be emphasized for this JD.",
    )
    skills_to_emphasize: list[str] = Field(
        default_factory=list,
        description="Verified candidate skills from retrieved chunks that directly match the JD.",
    )
    experience_to_highlight: list[str] = Field(
        default_factory=list,
        description="Verified internship, freelance, or work items from retrieved chunks worth emphasizing.",
    )
    missing_requirements: list[str] = Field(
        default_factory=list,
        description="JD requirements that are absent or not evidenced in the retrieved candidate chunks.",
    )
    honest_improvement_suggestions: list[str] = Field(
        default_factory=list,
        description="Truthful resume framing or skill-building suggestions without fabricating experience or metrics.",
    )


class JobFitAnalysisResult(BaseModel):
    eligible: bool = Field(
        description="True unless retrieved candidate evidence explicitly violates a hard JD disqualifier. Missing information alone is NOT proof of ineligibility."
    )
    eligibility_notes: str = Field(
        description="Explanation of eligibility status grounded in retrieved education/profile chunks, noting any unverified criteria honestly."
    )
    overall_fit_score: int = Field(ge=0, le=100, description="Explainable overall job-fit score (0-100).")
    score_breakdown: ScoreBreakdown
    matching_skills: list[str] = Field(default_factory=list)
    missing_skills: list[str] = Field(default_factory=list)
    relevant_projects: list[EvidenceClaim] = Field(default_factory=list)
    relevant_experience: list[EvidenceClaim] = Field(default_factory=list)
    strengths: list[EvidenceClaim] = Field(default_factory=list)
    gaps: list[str] = Field(default_factory=list)
    reasoning: str = Field(description="Concise, evidence-backed summary explaining the overall score.")
    resume_recommendations: ResumeRecommendations