'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase'

export default function OnboardingPage() {
  const [file, setFile] = useState(null)
  const [parsing, setParsing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const [resumeText, setResumeText] = useState('')
  const [skills, setSkills] = useState([])
  const [targetRoles, setTargetRoles] = useState([])
  const [locations, setLocations] = useState([])
  const [experienceLevel, setExperienceLevel] = useState('intern')
  const [threshold, setThreshold] = useState(70)
  const [skillInput, setSkillInput] = useState('')
  const [roleInput, setRoleInput] = useState('')
  const [locationInput, setLocationInput] = useState('')

  const router = useRouter()
  const supabase = createClient()

  const handleFileUpload = async (e) => {
    const uploadedFile = e.target.files[0]
    if (!uploadedFile) return
    setFile(uploadedFile)
    setParsing(true)
    setError('')

    try {
      const formData = new FormData()
      formData.append('resume', uploadedFile)

      const res = await fetch('/api/parse-resume', {
        method: 'POST',
        body: formData,
      })

      const data = await res.json()

      if (data.error) {
        setError(data.error)
      } else {
        setResumeText(data.resumeText)
        setSkills(data.skills || [])
        setTargetRoles(data.suggested_roles || [])
        setExperienceLevel(data.experience_level || 'intern')
      }
    } catch (err) {
      setError('Failed to parse resume. Try again or enter details manually.')
    }

    setParsing(false)
  }

  const addTag = (input, setInput, list, setList) => {
    if (input.trim() && !list.includes(input.trim())) {
      setList([...list, input.trim()])
      setInput('')
    }
  }

  const removeTag = (item, list, setList) => {
    setList(list.filter((i) => i !== item))
  }

  const handleSubmit = async () => {
    setSaving(true)
    setError('')

    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
      setError('Not logged in. Please log in again.')
      setSaving(false)
      return
    }

    const { error: dbError } = await supabase.from('user_profiles').upsert({
      user_id: user.id,
      resume_text: resumeText,
      target_roles: targetRoles,
      skills: skills,
      preferred_locations: locations,
      experience_level: experienceLevel,
      min_fit_threshold: threshold,
    })

    if (dbError) {
      setError(dbError.message)
    } else {
      router.push('/dashboard') // built in a later phase
    }

    setSaving(false)
  }

  return (
    <div className="min-h-screen bg-gray-50 py-10 px-4">
      <div className="max-w-xl mx-auto bg-white p-8 rounded-lg shadow-md">
        <h1 className="text-2xl font-bold mb-6">Tell us what you're looking for</h1>

        {/* Resume Upload */}
        <div className="mb-6">
          <label className="block text-sm font-medium mb-2">Upload Resume (PDF)</label>
          <input type="file" accept=".pdf" onChange={handleFileUpload} />
          {parsing && <p className="text-sm text-gray-500 mt-2">Parsing resume...</p>}
        </div>

        {/* Target Roles */}
        <div className="mb-6">
          <label className="block text-sm font-medium mb-2">Target Roles</label>
          <div className="flex gap-2 mb-2">
            <input
              type="text"
              value={roleInput}
              onChange={(e) => setRoleInput(e.target.value)}
              placeholder="e.g. AI/ML Intern"
              className="flex-1 border rounded px-3 py-2"
            />
            <button
              onClick={() => addTag(roleInput, setRoleInput, targetRoles, setTargetRoles)}
              className="bg-gray-200 px-4 rounded"
            >
              Add
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {targetRoles.map((role) => (
              <span key={role} className="bg-blue-100 px-3 py-1 rounded-full text-sm">
                {role}{' '}
                <button onClick={() => removeTag(role, targetRoles, setTargetRoles)}>×</button>
              </span>
            ))}
          </div>
        </div>

        {/* Skills */}
        <div className="mb-6">
          <label className="block text-sm font-medium mb-2">Skills</label>
          <div className="flex gap-2 mb-2">
            <input
              type="text"
              value={skillInput}
              onChange={(e) => setSkillInput(e.target.value)}
              placeholder="e.g. Python"
              className="flex-1 border rounded px-3 py-2"
            />
            <button
              onClick={() => addTag(skillInput, setSkillInput, skills, setSkills)}
              className="bg-gray-200 px-4 rounded"
            >
              Add
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {skills.map((skill) => (
              <span key={skill} className="bg-green-100 px-3 py-1 rounded-full text-sm">
                {skill}{' '}
                <button onClick={() => removeTag(skill, skills, setSkills)}>×</button>
              </span>
            ))}
          </div>
        </div>

        {/* Locations */}
        <div className="mb-6">
          <label className="block text-sm font-medium mb-2">Preferred Locations</label>
          <div className="flex gap-2 mb-2">
            <input
              type="text"
              value={locationInput}
              onChange={(e) => setLocationInput(e.target.value)}
              placeholder="e.g. Remote, Hyderabad"
              className="flex-1 border rounded px-3 py-2"
            />
            <button
              onClick={() => addTag(locationInput, setLocationInput, locations, setLocations)}
              className="bg-gray-200 px-4 rounded"
            >
              Add
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {locations.map((loc) => (
              <span key={loc} className="bg-purple-100 px-3 py-1 rounded-full text-sm">
                {loc}{' '}
                <button onClick={() => removeTag(loc, locations, setLocations)}>×</button>
              </span>
            ))}
          </div>
        </div>

        {/* Experience Level */}
        <div className="mb-6">
          <label className="block text-sm font-medium mb-2">Experience Level</label>
          <select
            value={experienceLevel}
            onChange={(e) => setExperienceLevel(e.target.value)}
            className="w-full border rounded px-3 py-2"
          >
            <option value="intern">Intern</option>
            <option value="fresher">Fresher</option>
            <option value="1-2yrs">1-2 years</option>
            <option value="3+yrs">3+ years</option>
          </select>
        </div>

        {/* Threshold */}
        <div className="mb-6">
          <label className="block text-sm font-medium mb-2">
            Minimum Fit Score: {threshold}%
          </label>
          <input
            type="range"
            min="40"
            max="95"
            value={threshold}
            onChange={(e) => setThreshold(Number(e.target.value))}
            className="w-full"
          />
        </div>

        {error && <p className="text-red-600 text-sm mb-4">{error}</p>}

        <button
          onClick={handleSubmit}
          disabled={saving}
          className="w-full bg-black text-white py-2 rounded hover:bg-gray-800 disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Save & Continue'}
        </button>
      </div>
    </div>
  )
}