// db/keys.js — centralized key structure
const keys = {
  user: (id) => `user:${id}`,
  userSettings: (id) => `user:${id}:settings`,
  userRole: (id) => `user:${id}:role`,

  userRecent: (id) => `user:${id}:recent`,
  userFavourites: (id) => `user:${id}:favs`,
  userHistory: (id, type) => `user:${id}:history:${type}`,

  toolUsage: (id, toolId) => `user:${id}:tool:${toolId}:usage`,
  toolDirectory: () => `tools:directory`,

  project: (id) => `project:${id}`,
  userProjects: (userId) => `user:${userId}:projects`,
  projectEnv: (id) => `project:${id}:env`,
  projectDeployments: (id) => `project:${id}:deployments`,
  projectBackups: (id) => `project:${id}:backups`,
  projectFiles: (id) => `project:${id}:files`,
  apiProfiles: (userId) => `user:${userId}:apiprofiles`,

  userNotifications: (id) => `user:${id}:notifications`,
  announcements: () => `admin:announcements`,
  auditLog: () => `admin:audit`,
};

module.exports = keys;
