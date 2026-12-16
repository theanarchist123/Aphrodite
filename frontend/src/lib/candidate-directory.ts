import { fetchRoleRiver, listRoles } from '@/lib/studio-api'
export async function fetchCandidateDirectory() {
  const roles = (await listRoles()).items
  const rivers = await Promise.all(roles.map(role => fetchRoleRiver(role.id)))
  return { roles, cases: rivers.flatMap(river => river.cases.map(c => ({ ...c, role_title: river.role.title }))) }
}
