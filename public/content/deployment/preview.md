# Branch previews

Application, runtime, CI or deployment changes on a branch with an open merge
request run the tests and build web, backend, and simulator images in GitLab.
Changes outside the application input paths skip application jobs; README files
under `apps/`, `pi/` or `simulator/` still match them. The images share the commit
SHA as their tag and can build while regressions run. After `preview:image` and
all native, backend and browser checks succeed, run the optional `preview:deploy`
job to start that commit on RoboForge. Later application-changing pushes update
an existing preview through `preview:update`; branches without preview containers
are skipped.
Skipping deployment does not block the pipeline or merge request.

Branches with an open MR run one MR pipeline per push. Other branches run a
branch pipeline; the default branch keeps its deployment pipeline. Image builds
reuse Docker layers on the runner and prune only cache unused for seven days.
All three images target `linux/amd64` and build on the `roboforge` runner.
`preview:image` imports the resolved AMD64 native image digest from the native
`ci:environment` matrix lane instead of compiling RTAB-Map for each application
build. An empty registry or changed dependency recipe still requires a cold SDK
build, but runner cache cleanup does not discard published images. Release
images on `main` reuse the same AMD64 dependency image.
Application compilation also uses a persistent, architecture-specific ccache
mount on the builder. Source changes reuse unchanged compiler results while
the separate native test jobs still run. The first build, compiler/header changes,
or removal of that builder cache require fresh compilation. Image builds compile
only `robot_runtime`, with `BUILD_TESTING=OFF`; they do not install test dependencies
or run CTest. Deployment still requires the native, backend and browser test jobs
to pass. Native execution and server image compilation both target AMD64.
See [GitLab workflow rules](https://docs.gitlab.com/ci/yaml/workflow/) and
[Docker cache cleanup](https://docs.docker.com/reference/cli/docker/buildx/prune/).

For a branch named `feature/map`, GitLab uses the slug `feature-map`, giving
`https://feature-map.reinout.dance`. Each branch has its own Compose project and
simulator, so several previews can run at once. A new push to the same branch
builds images when application inputs change; deploying them updates only that
branch's containers. See the [CI pipeline guide](ci.md) for dependency caching
and the regression job graph.

## One-time setup

The existing Pi preview network, containers and Cloudflare connector are not
moved by changing CI runner tags. Before deploying previews on RoboForge,
configure the production network and wildcard Cloudflare route below on that
host. The production Tailscale Funnel hostname alone does not provide
`*.reinout.dance` routing. Existing Pi previews must be stopped on the old host;
the RoboForge stop job only removes containers on RoboForge.

1. Start the [production Compose stack](raspberry-pi.md#start-the-stack) on
   RoboForge first. The preview router joins its `robo-twin_default` network so the
   existing Cloudflare Tunnel container can reach it.
2. Use the `roboforge` Docker runner for branch image builds. In that
   runner's `[runners.docker]` configuration, include
   `volumes = ["/cache", "/var/run/docker.sock:/var/run/docker.sock"]`.
   The runner container's own socket mount is not enough: each job container
   needs the mount too. Branch builds have full control of the production
   Docker host, so only run them for branches whose authors you trust.
3. The preview runner needs the Docker Compose plugin as well as its socket
   mount. The deploy job logs in to the registry with GitLab job credentials;
   no deploy token or branch checkout on RoboForge is needed for deployments.
4. On the **existing production Cloudflare Tunnel**, add a published hostname
   `*.reinout.dance` with service URL `http://preview-router:80`. Check that
   Cloudflare DNS has a proxied wildcard CNAME `*` pointing at the tunnel.
   The tunnel container reaches the preview router over `robo-twin_default`.
   Port 8081 is also available on RoboForge loopback for local checks. Cloudflare
   handles HTTPS; the router handles branch hostnames.
   [Cloudflare's tunnel configuration](https://developers.cloudflare.com/tunnel/features/locally-managed-tunnels/configuration-file/#wildcards)
   supports a wildcard hostname.

## View a branch

After an application-changing push, wait for `preview:image`, `native:test`,
`backend:test` and all four `web:e2e` jobs to succeed, then click Run on
`preview:deploy` in the GitLab pipeline. When deployment succeeds, open the
environment link or visit the branch URL. For example:

```text
https://feature-map.reinout.dance
```

The deploy job starts the shared Caddy router if needed, pulls the three images,
and updates the branch's Compose project. It waits for the web and backend
health checks before succeeding. Once started, successful pipelines update the
preview automatically. Stopping it disables these updates until someone runs
`preview:deploy` again. Automatic updates use the same serialized deployment
script and global `previews` lock, including across branches, but do not create
GitLab deployment records: the original manual
deployment retains its environment and stop action.
When the merge request is merged or
closed, GitLab runs `preview:stop` to remove that branch's Compose project.
There is no What’s Up Docker (WUD) in preview.

The stop job deliberately stays manual in YAML: GitLab invokes it through
`on_stop` on MR merge or close. It has no build dependencies and removes only
Docker resources labeled with that preview's Compose project, without checking
out the deleted branch. See [GitLab environment cleanup](https://docs.gitlab.com/ci/environments/#stop-an-environment-when-a-merge-request-is-merged-or-closed).

To free CPU and memory, run `preview:stop` in GitLab. It removes that branch's
web, backend, and Gazebo containers. Pausing the simulation keeps Gazebo in
memory. Existing previews keep running until stopped, merged, or closed.
See [GitLab manual jobs](https://docs.gitlab.com/ci/jobs/job_control/#create-a-job-that-must-be-run-manually).

Alternatively, run this from a checkout on RoboForge, substituting the branch slug:

```sh
./docker/deploy-preview.sh --down feature-map
```

The deploy job uses the commit SHA, so the deployment does not depend on
mutable `latest` tags. Branch names are converted to GitLab's
`CI_COMMIT_REF_SLUG`; different branch names that produce the same slug would
share a preview URL, so give preview branches distinct slugs.
