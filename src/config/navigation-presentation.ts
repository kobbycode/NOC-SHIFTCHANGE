export const navigationGroups = [
  { title: "Workspace", labels: ["Dashboard", "Shift Operations"] },
  { title: "Communication", labels: ["Central Chat", "Notifications"] },
  { title: "Operations", labels: ["Shift Management", "Technician Pairs", "Technicians", "Attendance", "Task Management", "My Tasks", "Sections Record", "Equipment", "Handovers", "Handover Review", "Stations & Sections", "Reports"] },
  { title: "Administration", labels: ["User Management", "Audit Logs", "Settings"] },
];

export function navigationGroupForLabel(label: string) {
  return navigationGroups.find(group => group.labels.includes(label))?.title.toLowerCase() ?? "more";
}
