import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { useStudioAuth } from '@/lib/studio-auth'
import { fetchCandidateDirectory } from '@/lib/candidate-directory'
import { SAMPLE_CASES } from '@/mocks/master-fixtures'
export function CandidatesPage() {
 const { sampleMode, auth } = useStudioAuth()
 const [search, setSearch] = useState('')
 const [reviewOnly, setReviewOnly] = useState(false)
 const query = useQuery({ queryKey: ['candidate-directory', auth?.workspace.id, sampleMode], queryFn: async () => sampleMode ? { cases: SAMPLE_CASES } : fetchCandidateDirectory() })
 const cases = (query.data?.cases ?? []).filter(c => (c.candidate_name + ' ' + c.role_title + ' ' + c.ref).toLowerCase().includes(search.toLowerCase()) && (!reviewOnly || Object.values(c.proof_state).includes('in_doubt')))
 return <div className="wrap py-8 flex flex-col gap-5"><div className="flex justify-between items-center gap-3"><div><h1>Candidates</h1><p className="text-sm text-[var(--ink-2)]">Find candidates across all jobs and open their next hiring step.</p></div><Link className="aph-btn primary" to="/studio/roles">Invite candidate</Link></div>
 <div className="flex flex-wrap gap-4 items-center"><input aria-label="Search candidates" placeholder="Search name, job or case number" value={search} onChange={e => setSearch(e.target.value)} className="px-4 py-2 flex-1 min-w-48"/><label className="text-sm flex gap-2"><input type="checkbox" checked={reviewOnly} onChange={e=>setReviewOnly(e.target.checked)}/>Needs review</label></div>
 {query.isLoading ? <p>Loading candidates…</p> : query.isError ? <p role="alert">Candidates could not be loaded. <button className="aph-btn" onClick={()=>void query.refetch()}>Try again</button></p> : <div className="aph-panel overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-[var(--line)] text-[var(--ink-2)]"><th className="p-3">Candidate</th><th className="p-3">Job</th><th className="p-3">Stage</th><th className="p-3">Next action</th></tr></thead><tbody>{cases.map(c => {const needsReview=Object.values(c.proof_state).includes('in_doubt');return <tr key={c.id} className="border-b border-[var(--line)]"><td className="p-3"><Link className="font-semibold text-[var(--accent)]" to={'/studio/cases/'+encodeURIComponent(c.id)}>{c.candidate_name}</Link><div className="text-xs text-[var(--ink-2)]">{c.ref}</div></td><td className="p-3">{c.role_title}</td><td className="p-3 capitalize">{c.stage.replaceAll('_',' ')}</td><td className="p-3">{needsReview ? 'Review verification' : c.stage === 'decision' ? 'Review feedback' : c.stage === 'hired' ? 'Check joining progress' : 'View progress'}</td></tr>})}</tbody></table>{!cases.length && <p className="py-8 text-center text-sm">No candidates match these filters.</p>}</div>}
 </div>
}
