import { Document, Page, Text, View, StyleSheet, Link } from '@react-pdf/renderer'

const styles = StyleSheet.create({
  page: { padding: 32, fontSize: 9.5, fontFamily: 'Helvetica' },
  name: { fontSize: 18, fontWeight: 'bold', textAlign: 'center' },
  contactRow: {
    flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap',
    marginTop: 3, marginBottom: 8,
  },
  contactText: { fontSize: 8.5, color: '#333', marginHorizontal: 5 },
  contactLink: { fontSize: 8.5, color: '#2563eb', marginHorizontal: 5, textDecoration: 'none' },
  sectionTitle: {
    fontSize: 10.5, fontWeight: 'bold', marginTop: 8, marginBottom: 3,
    borderBottomWidth: 1, borderBottomColor: '#333', paddingBottom: 2,
    textTransform: 'uppercase',
  },
  summary: { fontSize: 9.5, lineHeight: 1.4, marginBottom: 2 },
  entryHeader: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  entryTitle: { fontSize: 10, fontWeight: 'bold' },
  entryOrg: { fontSize: 9.5, fontStyle: 'italic' },
  entryDates: { fontSize: 9, color: '#555' },
  entryLinks: { flexDirection: 'row' },
  linkTag: { fontSize: 8.5, color: '#2563eb', marginLeft: 8, textDecoration: 'none' },
  bullet: { fontSize: 9, marginBottom: 1.5, lineHeight: 1.3, marginLeft: 2 },
  skillLine: { fontSize: 9, marginBottom: 2, lineHeight: 1.3 },
  skillCategory: { fontWeight: 'bold' },
  eduRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 3 },
  eduLeft: { fontSize: 9.5 },
  eduDates: { fontSize: 9, color: '#555' },
})

export function ResumeDocument({ content }) {
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <Text style={styles.name}>{content.name}</Text>
        <View style={styles.contactRow}>
          {content.phone && <Text style={styles.contactText}>{content.phone}</Text>}
          {content.email && <Text style={styles.contactText}>{content.email}</Text>}
          {content.githubUrl && <Link src={content.githubUrl} style={styles.contactLink}>GitHub</Link>}
          {content.linkedinUrl && <Link src={content.linkedinUrl} style={styles.contactLink}>LinkedIn</Link>}
          {content.portfolioUrl && <Link src={content.portfolioUrl} style={styles.contactLink}>Portfolio</Link>}
        </View>

        <Text style={styles.sectionTitle}>Summary</Text>
        <Text style={styles.summary}>{content.summary}</Text>

        {content.experience?.length > 0 && (
          <>
            <Text style={styles.sectionTitle}>Work Experience</Text>
            {content.experience.map((exp, i) => (
              <View key={i}>
                <View style={styles.entryHeader}>
                  <Text style={styles.entryTitle}>{exp.title}{exp.org ? ` | ${exp.org}` : ''}</Text>
                  <Text style={styles.entryDates}>{exp.dates}</Text>
                </View>
                {exp.bullets?.map((b, j) => (
                  <Text key={j} style={styles.bullet}>• {b}</Text>
                ))}
              </View>
            ))}
          </>
        )}

        {content.skillCategories?.length > 0 && (
          <>
            <Text style={styles.sectionTitle}>Skills</Text>
            {content.skillCategories.map((cat, i) => (
              <Text key={i} style={styles.skillLine}>
                <Text style={styles.skillCategory}>{cat.category}: </Text>
                {cat.skills}
              </Text>
            ))}
          </>
        )}

        {content.projects?.length > 0 && (
          <>
            <Text style={styles.sectionTitle}>Projects</Text>
            {content.projects.map((proj, i) => (
              <View key={i}>
                <View style={styles.entryHeader}>
                  <Text style={styles.entryTitle}>{proj.title}</Text>
                  <View style={styles.entryLinks}>
                    {proj.github_url && <Link src={proj.github_url} style={styles.linkTag}>GitHub</Link>}
                    {proj.live_url && <Link src={proj.live_url} style={styles.linkTag}>Live Demo</Link>}
                  </View>
                </View>
                {proj.tech && <Text style={styles.entryOrg}>{proj.tech}</Text>}
                {proj.bullets?.map((b, j) => (
                  <Text key={j} style={styles.bullet}>• {b}</Text>
                ))}
              </View>
            ))}
          </>
        )}

        {content.certifications?.length > 0 && (
          <>
            <Text style={styles.sectionTitle}>Certifications & Achievements</Text>
            {content.certifications.map((cert, i) => (
              <View key={i} style={styles.entryHeader}>
                <Text style={styles.bullet}>
                  {cert.title}{cert.issuer ? ` — ${cert.issuer}` : ''}
                </Text>
                <Text style={styles.entryDates}>{cert.date_earned}</Text>
              </View>
            ))}
          </>
        )}

        {content.education?.length > 0 && (
          <>
            <Text style={styles.sectionTitle}>Education</Text>
            {content.education.map((edu, i) => (
              <View key={i} style={styles.eduRow}>
                <Text style={styles.eduLeft}>
                  {edu.institution}{edu.degree ? ` | ${edu.degree}` : ''}{edu.extra ? ` | ${edu.extra}` : ''}
                </Text>
                <Text style={styles.eduDates}>{edu.dates}</Text>
              </View>
            ))}
          </>
        )}
      </Page>
    </Document>
  )
}