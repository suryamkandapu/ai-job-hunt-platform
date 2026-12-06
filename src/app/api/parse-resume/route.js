import { NextResponse } from 'next/server'
import pdf from 'pdf-parse/lib/pdf-parse.js'

export async function POST(request) {
  try {
    const formData = await request.formData()
    const file = formData.get('resume')

    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 })
    }

    // Convert uploaded file to a buffer pdf-parse can read
    const arrayBuffer = await file.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    const data = await pdf(buffer)
    const resumeText = data.text

    // Send extracted text to Groq to pull structured fields
    const groqResponse = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${process.env.GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model: 'openai/gpt-oss-120b',
        messages: [
          {
            role: 'system',
            content: `You extract structured data from resumes. Return ONLY valid JSON, no markdown, no preamble. Format:
{
  "skills": ["skill1", "skill2", ...],
  "suggested_roles": ["role1", "role2", ...],
  "experience_level": "intern" | "fresher" | "1-2yrs" | "3+yrs"
}`,
          },
          {
            role: 'user',
            content: resumeText,
          },
        ],
      }),
    })

    const groqData = await groqResponse.json()

if (!groqResponse.ok || !groqData.choices) {
  console.error('Groq API error response:', JSON.stringify(groqData, null, 2))
  return NextResponse.json(
    { error: `Groq API error: ${groqData.error?.message || 'Unknown error'}` },
    { status: 500 }
  )
}

const extracted = JSON.parse(groqData.choices[0].message.content)

    return NextResponse.json({
      resumeText,
      ...extracted,
    })
  } catch (error) {
    console.error('Resume parsing error:', error)
    return NextResponse.json({ error: 'Failed to parse resume' }, { status: 500 })
  }
}