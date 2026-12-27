export function mergeCatalogMissions(baseMissions = [], catalogMissions = []) {
  const byId = new Map(baseMissions.map((mission) => [mission.id, { ...mission }]));
  for (const mission of catalogMissions) {
    if (!mission?.id) continue;
    byId.set(mission.id, { ...(byId.get(mission.id) || {}), ...mission });
  }
  return [...byId.values()];
}
