import { NextResponse } from 'next/server'

const SCORING_SYSTEM_PROMPT = `You are a strict, honest technical recruiter evaluating candidate-job fit.

Given a candidate's resume, education details, and a job description, return ONLY valid JSON (no markdown, no preamble) in this exact format:
{
  "title": "<extracted job title from the JD>",
  "company": "<extracted company name from the JD, or 'Unknown' if not stated>",
  "fit_score": <integer 0-100>,
  "reasoning": "<one short sentence explaining the score>",
  "pitch": "<2-3 sentence tailored pitch the candidate could use when applying, written in first person>",
  "eligible": <true or false>,
  "missing_skills": ["<skill1>", "<skill2>"]
}

CRITICAL — CHECK FOR HARD DISQUALIFIERS FIRST:
Scan the ENTIRE job description for explicit eligibility restrictions (graduation status, minimum years of experience like "6+ years", degree/college tier requirements, work authorization). If a hard disqualifier applies, set "eligible": false and cap "fit_score" at 15. A general "1-2 years preferred" is NOT a hard disqualifier for a strong fresher — treat that as a normal scoring factor, not disqualifying.

MISSING SKILLS: up to 5 specific skills named in the JD the candidate's resume doesn't show evidence of.

Scoring guidelines (only when eligible):
85-100 excellent, 60-84 good, 30-59 weak, 0-29 poor. Be honest and critical.`

export async function POST(request) {
  try {
    const body = await request.json()
    const {
      jdText, sourceUrl, resumeText, skills, targetRoles,
      collegeName, degree, specialization, graduationYear, cgpa,
    } = body

    if (!jdText || jdText.trim().length < 20) {
      return NextResponse.json({ error: 'Please paste a fuller job description.' }, { status: 400 })
    }

    const educationLine = `${degree || 'N/A'} in ${specialization || 'N/A'}, ${collegeName || 'N/A'}, graduating ${graduationYear || 'N/A'}, CGPA: ${cgpa || 'N/A'}`

    const userContext = `CANDIDATE RESUME:\n${resumeText || 'Not provided'}\n\nCANDIDATE EDUCATION: ${educationLine}\nCANDIDATE SKILLS: ${(skills || []).join(', ')}\nCANDIDATE TARGET ROLES: ${(targetRoles || []).join(', ')}\n\nJOB DESCRIPTION (pasted by user):\n${jdText.slice(0, 4000)}`

    const groqResponse = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${process.env.GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model: 'openai/gpt-oss-120b',
        messages: [
          { role: 'system', content: SCORING_SYSTEM_PROMPT },
          { role: 'user', content: userContext },
        ],
        temperature: 0.3,
      }),
    })

    const groqData = await groqResponse.json()

    if (!groqResponse.ok || !groqData.choices) {
      console.error('Groq error:', JSON.stringify(groqData, null, 2))
      return NextResponse.json({ error: 'Failed to analyze job. Try again.' }, { status: 500 })
    }

    let raw = groqData.choices[0].message.content
    raw = raw.replace('```json', '').replace('```', '').trim()
    const result = JSON.parse(raw)

    return NextResponse.json({ ...result, jdText, sourceUrl })
  } catch (err) {
    console.error('Analyze job error:', err)
    return NextResponse.json({ error: 'Something went wrong analyzing this job.' }, { status: 500 })
  }
}