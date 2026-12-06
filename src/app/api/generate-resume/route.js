import { NextResponse } from 'next/server'
import { renderToBuffer } from '@react-pdf/renderer'
import { ResumeDocument } from './template.jsx'

export const runtime = 'nodejs'

const CONTENT_PROMPT = `You are a professional resume editor. You will be given a candidate's EXISTING RESUME (verbatim, the authoritative source of truth) and a target job description.

Your ONLY job is to REWORD the existing resume content to naturally emphasize keywords relevant to the job description. This is a re-wording task, not a summarization, restructuring, or trimming task. You must preserve:

- The SAME sections, in the SAME order, as the original resume.
- WORK EXPERIENCE: if the resume has a work experience section, you MUST include it in full — every entry, every bullet — regardless of how relevant it looks for this specific job. Never omit it.
- The SAME NUMBER of bullets under each work experience entry and each project as in the original — do not add or remove bullets, only reword them.
- Skills grouped into the EXACT SAME CATEGORIES as they appear in the original resume (e.g. "Programming Languages", "Frontend Technologies", etc.) — preserve the category names and which skills belong to which category. Do not flatten into one list. Do not invent new categories.
- The summary paragraph at roughly the same length as the original.
- Every education entry exactly as it appears (institution, degree, dates, GPA/percentage if present) — do not drop any.

Return ONLY valid JSON (no markdown) in this exact format:
{
  "summary": "<reworded summary, same approx length as original>",
  "skill_categories": [
    {"category": "<category name exactly as in resume>", "skills": "<comma-separated skills in this category, reordered so JD-relevant ones come first within the category — but include ALL of them>"}
  ],
  "experience": [
    {"title": "", "org": "", "dates": "", "bullets": ["<same count as original entry, reworded>"]}
  ],
  "projects": [
    {"title": "", "tech": "", "bullets": ["<same count as original entry, reworded>"]}
  ],
  "education": [
    {"institution": "", "degree": "", "dates": "", "extra": "<e.g. CGPA/percentage if present, else empty>"}
  ]
}

CRITICAL RULES:
1. NEVER invent a skill, project, job title, company, metric, or achievement not present in the original resume.
2. NEVER drop the work experience section if the original resume has one — it must always appear, unaffected by JD relevance.
3. NEVER change facts — only reword for language/keyword alignment with the job description.
4. This must read as the SAME resume, same length, same content — only the wording changed.`

async function generateTailoredContent({ resumeText, jobTitle, jdText }, maxRetries = 4) {
  const userContext = `CANDIDATE'S EXISTING RESUME (verbatim, authoritative source):
${resumeText}

TARGET JOB: ${jobTitle}
JOB DESCRIPTION:
${jdText.slice(0, 3000)}`

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${process.env.GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model: 'openai/gpt-oss-120b',
        messages: [
          { role: 'system', content: CONTENT_PROMPT },
          { role: 'user', content: userContext },
        ],
        temperature: 0.25,
        max_tokens: 4000,
      }),
    })

    const data = await res.json()

    // Check the error CODE in the body, not just the HTTP status — Groq
    // doesn't always use 429 for rate-limit errors on this endpoint.
    const isRateLimit = data?.error?.code === 'rate_limit_exceeded'

    if (isRateLimit) {
      const message = data.error.message || ''
      const match = message.match(/try again in ([\d.]+)(ms|s)/)
      let waitMs = 6000
      if (match) {
        const [, value, unit] = match
        waitMs = (unit === 'ms' ? parseFloat(value) : parseFloat(value) * 1000) + 500
      }
      console.log(`Rate limited, waiting ${waitMs}ms (attempt ${attempt + 1}/${maxRetries})`)
      await new Promise((resolve) => setTimeout(resolve, waitMs))
      continue
    }

    if (!res.ok || !data.choices) {
      throw new Error('Groq content generation failed: ' + JSON.stringify(data))
    }

    let raw = data.choices[0].message.content
    const finishReason = data.choices[0].finish_reason
    raw = raw.replace('```json', '').replace('```', '').trim()

    try {
      return JSON.parse(raw)
    } catch (parseErr) {
      console.error(`Failed to parse Groq JSON. finish_reason: "${finishReason}". Raw content was:`, raw)
      if (finishReason === 'length') {
        throw new Error('Response was cut off (hit token/quota limit).')
      }
      throw new Error('Groq returned malformed JSON. Try again.')
    }
  }

  throw new Error('Gave up after repeated rate-limit retries. Try again in a minute.')
}

function extractLinksFromResume(resumeText) {
  const githubMatch = resumeText.match(/https?:\/\/(www\.)?github\.com\/[^\s)]+/i)
  const linkedinMatch = resumeText.match(/https?:\/\/(www\.)?linkedin\.com\/[^\s)]+/i)
  const allUrls = resumeText.match(/https?:\/\/[^\s)]+/gi) || []
  const portfolioMatch = allUrls.find((u) => !/github\.com|linkedin\.com/i.test(u))
  return {
    githubUrl: githubMatch ? githubMatch[0] : null,
    linkedinUrl: linkedinMatch ? linkedinMatch[0] : null,
    portfolioUrl: portfolioMatch || null,
  }
}

function fillMissingLinks(resumeProjects, profileProjects) {
  return resumeProjects.map((proj) => {
    const match = (profileProjects || []).find((p) =>
      p.title && proj.title &&
      (p.title.toLowerCase().includes(proj.title.toLowerCase()) ||
       proj.title.toLowerCase().includes(p.title.toLowerCase()))
    )
    return {
      ...proj,
      github_url: match?.github_url || null,
      live_url: match?.live_url || null,
    }
  })
}

export async function POST(request) {
  try {
    const body = await request.json()
    const {
      name, email, phone, linkedinUrl, githubUrl, portfolioUrl,
      resumeText, degree, specialization, collegeName, graduationYear, cgpa,
      projects, certifications, jobTitle, jdText,
    } = body

    if (!jdText || !resumeText) {
      return NextResponse.json({ error: 'Missing job description or resume.' }, { status: 400 })
    }

    const aiResult = await generateTailoredContent({
      resumeText,
      jobTitle: jobTitle || 'this role',
      jdText,
    })

    const projectsWithLinks = fillMissingLinks(aiResult.projects || [], projects)

    const resumeLinks = extractLinksFromResume(resumeText)
    const finalGithubUrl = resumeLinks.githubUrl || githubUrl || null
    const finalLinkedinUrl = resumeLinks.linkedinUrl || linkedinUrl || null
    const finalPortfolioUrl = resumeLinks.portfolioUrl || portfolioUrl || null

    // Education: prefer what the AI extracted from the resume itself.
    // Only fall back to profile fields if the resume had nothing usable.
    let education = aiResult.education || []
    if (education.length === 0 && collegeName) {
      education = [{
        institution: collegeName,
        degree: `${degree || ''} in ${specialization || ''}`.trim(),
        dates: graduationYear ? `Graduating ${graduationYear}` : '',
        extra: cgpa ? `CGPA: ${cgpa}` : '',
      }]
    }

    const content = {
      name,
      email,
      phone,
      linkedinUrl: finalLinkedinUrl,
      githubUrl: finalGithubUrl,
      portfolioUrl: finalPortfolioUrl,
      summary: aiResult.summary,
      skillCategories: aiResult.skill_categories || [],
      experience: aiResult.experience || [],
      projects: projectsWithLinks,
      certifications: certifications || [],
      education,
    }

    const pdfBuffer = await renderToBuffer(<ResumeDocument content={content} />)

    return new NextResponse(pdfBuffer, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="resume-tailored.pdf"`,
      },
    })
  } catch (err) {
    console.error('Resume generation error:', err)
    return NextResponse.json({ error: 'Failed to generate resume.' }, { status: 500 })
  }
}