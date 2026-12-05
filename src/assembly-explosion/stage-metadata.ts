import type { AnyCircuitElement } from "circuit-json"

export interface ExplosionUnverifiedContact {
  id: string
  category: "annotated_unverified" | "incomplete_verification"
  summary: string
}

export interface ExplosionStageMetadata {
  name: string
  displayName?: string
  instructions?: string
  unverifiedContacts: ExplosionUnverifiedContact[]
}

function nonBlankString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

/**
 * Extract presentation metadata (`displayName`, plain-text `instructions`) and
 * annotated/unverified deformation contact notices keyed by stable stage `name`,
 * keeping reference identity strictly separate from UI presentation.
 */
export function extractExplosionStageMetadata(
  elements: readonly AnyCircuitElement[],
): Record<string, ExplosionStageMetadata> {
  const byName: Record<string, ExplosionStageMetadata> = {}
  const stageNameById = new Map<string, string>()
  const stageNameByMoveId = new Map<string, string>()

  for (const element of elements) {
    if (element.type !== "cad_explosion_stage") continue
    const raw = element as Record<string, unknown>
    const name = typeof element.name === "string" ? element.name : ""
    if (!name) continue
    const stageId =
      typeof element.cad_explosion_stage_id === "string"
        ? element.cad_explosion_stage_id
        : undefined
    if (stageId) stageNameById.set(stageId, name)

    const displayName = nonBlankString(raw.display_name ?? raw.displayName)
    const instructions = nonBlankString(raw.instructions)
    const unverifiedContacts: ExplosionUnverifiedContact[] = []

    if (
      raw.verification_status === "unverified" ||
      raw.verification_status === "incomplete"
    ) {
      unverifiedContacts.push({
        id: `${name}:verification`,
        category:
          raw.verification_status === "incomplete"
            ? "incomplete_verification"
            : "annotated_unverified",
        summary:
          nonBlankString(raw.verification_reason ?? raw.explanation) ??
          "Unverified clearance (manual deformation or incomplete path verification)",
      })
    }

    byName[name] = {
      name,
      displayName,
      instructions,
      unverifiedContacts,
    }
  }

  for (const element of elements) {
    if (element.type !== "cad_explosion_move") continue
    const stageName = stageNameById.get(element.cad_explosion_stage_id)
    if (stageName) {
      stageNameByMoveId.set(element.cad_explosion_move_id, stageName)
    }
    const raw = element as Record<string, unknown>
    const moveContacts = Array.isArray(raw.expected_contacts)
      ? raw.expected_contacts
      : Array.isArray(raw.unverified_contacts)
        ? raw.unverified_contacts
        : []
    if (stageName && moveContacts.length > 0 && byName[stageName]) {
      for (const [idx, contact] of moveContacts.entries()) {
        const c = (contact ?? {}) as Record<string, unknown>
        byName[stageName].unverifiedContacts.push({
          id: `${element.cad_explosion_move_id}:contact:${idx}`,
          category: "annotated_unverified",
          summary:
            nonBlankString(c.explanation ?? c.message ?? c.reason) ??
            "Annotated deformation contact (not physically clearance-verified)",
        })
      }
    }
  }

  for (const element of elements) {
    const raw = element as Record<string, unknown>
    const elType = String(raw.type ?? "")
    const isAnnotatedContact =
      elType === "cad_explosion_contact_annotation" ||
      elType === "cad_explosion_unverified_contact" ||
      (elType === "cad_explosion_collision_error" &&
        (raw.annotated === true ||
          raw.expected === true ||
          raw.verification_status === "unverified" ||
          raw.verification_status === "annotated_unverified" ||
          raw.verification_status === "incomplete"))
    if (!isAnnotatedContact) continue

    const stageName =
      nonBlankString(raw.stage_name ?? raw.stageName) ??
      (typeof raw.cad_explosion_stage_id === "string"
        ? stageNameById.get(raw.cad_explosion_stage_id)
        : undefined) ??
      (typeof raw.cad_explosion_move_id === "string"
        ? stageNameByMoveId.get(raw.cad_explosion_move_id)
        : undefined)

    if (!stageName || !byName[stageName]) continue
    const category =
      raw.verification_status === "incomplete"
        ? "incomplete_verification"
        : "annotated_unverified"
    const summary =
      nonBlankString(raw.explanation ?? raw.message ?? raw.reason) ??
      "Annotated deformation contact (clearance not physically validated)"
    const id =
      nonBlankString(
        raw.cad_explosion_contact_annotation_id ??
          raw.cad_explosion_collision_error_id,
      ) ?? `${stageName}:diag:${byName[stageName].unverifiedContacts.length}`
    byName[stageName].unverifiedContacts.push({ id, category, summary })
  }

  return byName
}
