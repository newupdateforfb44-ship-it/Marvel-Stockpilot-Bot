// services/lifecycleService.js — send start/stop/restart/rebuild to the worker
const worker = require('./workerClient');
const projectSvc = require('./projectService');

async function run(project, action) {
  const env = await projectSvc.getEnv(project.id);
  return worker.dispatch({
    action,
    projectId: project.id,
    runtime: project.runtime,
    startCommand: project.startCommand,
    installCommand: project.installCommand,
    env,
  });
}

module.exports = { run };
