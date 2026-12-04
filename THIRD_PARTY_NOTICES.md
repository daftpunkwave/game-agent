# Third-Party Notices

Portions of game-agent are derived from software distributed under the MIT License. The copyright notices and the license text are reproduced below, as that license requires.

```text
MIT License

Copyright (c) 2026 DeepSeek
Copyright (c) 2021-present Shigma
Copyright (c) 2026 Magolor

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## MIT portions adapted from a progress-check plugin

The interval-report scheduler, the independent model query, and the compact report format in `packages/experimental/timeline` are adapted from kermanx's progress-check plugin. Those portions remain under the MIT License below.

```text
MIT License

Copyright (c) 2026 kermanx

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Apache License 2.0 portions

The patch parser and text updater in `packages/fs/fs-patch` adapt patch parsing and text updates from OpenAI Codex rust-v0.158.0 (`codex-rs/apply-patch`: `parser.rs`, `streaming_parser.rs`, `seek_sequence.rs`, `file_update.rs`, with `text_file.rs` as a reference for line-ending representations). Some of its tests are adapted from `file_update_tests.rs` and `lib.rs` in the same directory.

Copyright 2025 OpenAI. Those portions remain under the Apache License 2.0 below.

Modifications: a pure TypeScript batch API, original-input line locations, serializable records, explicit rejection of environment-routing headers, and a file-system-independent updater that normalizes line endings to LF with structured failures.

```text
                                 Apache License
                           Version 2.0, January 2004
                        http://www.apache.org/licenses/

TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

1.  Definitions.

    "License" shall mean the terms and conditions for use, reproduction,
    and distribution as defined by Sections 1 through 9 of this document.

    "Licensor" shall mean the copyright owner or entity authorized by
    the copyright owner that is granting the License.

    "Legal Entity" shall mean the union of the acting entity and all
    other entities that control, are controlled by, or are under common
    control with that entity. For the purposes of this definition,
    "control" means (i) the power, direct or indirect, to cause the
    direction or management of such entity, whether by contract or
    otherwise, or (ii) ownership of fifty percent (50%) or more of the
    outstanding shares, or (iii) beneficial ownership of such entity.

    "You" (or "Your") shall mean an individual or Legal Entity
    exercising permissions granted by this License.

    "Source" form shall mean the preferred form for making modifications,
    including but not limited to software source code, documentation
    source, and configuration files.

    "Object" form shall mean any form resulting from mechanical
    transformation or translation of a Source form, including but
    not limited to compiled object code, generated documentation,
    and conversions to other media types.

    "Work" shall mean the work of authorship, whether in Source or
    Object form, made available under the License, as indicated by a
    copyright notice that is included in or attached to the work
    (an example is provided in the Appendix below).

    "Derivative Works" shall mean any work, whether in Source or Object
    form, that is based on (or derived from) the Work and for which the
    editorial revisions, annotations, elaborations, or other modifications
    represent, as a whole, an original work of authorship. For the purposes
    of this License, Derivative Works shall not include works that remain
    separable from, or merely link (or bind by name) to the interfaces of,
    the Work and Derivative Works thereof.

    "Contribution" shall mean any work of authorship, including
    the original version of the Work and any modifications or additions
    to that Work or Derivative Works thereof, that is intentionally
    submitted to Licensor for inclusion in the Work by the copyright owner
    or by an individual or Legal Entity authorized to submit on behalf of
    the copyright owner. For the purposes of this definition, "submitted"
    means any form of electronic, verbal, or written communication sent
    to the Licensor or its representatives, including but not limited to
    communication on electronic mailing lists, source code control systems,
    and issue tracking systems that are managed by, or on behalf of, the
    Licensor for the purpose of discussing and improving the Work, but
    excluding communication that is conspicuously marked or otherwise
    designated in writing by the copyright owner as "Not a Contribution."

    "Contributor" shall mean Licensor and any individual or Legal Entity
    on behalf of whom a Contribution has been received by Licensor and
    subsequently incorporated within the Work.

2.  Grant of Copyright License. Subject to the terms and conditions of
    this License, each Contributor hereby grants to You a perpetual,
    worldwide, non-exclusive, no-charge, royalty-free, irrevocable
    copyright license to reproduce, prepare Derivative Works of,
    publicly display, publicly perform, sublicense, and distribute the
    Work and such Derivative Works in Source or Object form.

3.  Grant of Patent License. Subject to the terms and conditions of
    this License, each Contributor hereby grants to You a perpetual,
    worldwide, non-exclusive, no-charge, royalty-free, irrevocable
    (except as stated in this section) patent license to make, have made,
    use, offer to sell, sell, import, and otherwise transfer the Work,
    where such license applies only to those patent claims licensable
    by such Contributor that are necessarily infringed by their
    Contribution(s) alone or by combination of their Contribution(s)
    with the Work to which such Contribution(s) was submitted. If You
    institute patent litigation against any entity (including a
    cross-claim or counterclaim in a lawsuit) alleging that the Work
    or a Contribution incorporated within the Work constitutes direct
    or contributory patent infringement, then any patent licenses
    granted to You under this License for that Work shall terminate
    as of the date such litigation is filed.

4.  Redistribution. You may reproduce and distribute copies of the
    Work or Derivative Works thereof in any medium, with or without
    modifications, and in Source or Object form, provided that You
    meet the following conditions:

    (a) You must give any other recipients of the Work or
    Derivative Works a copy of this License; and

    (b) You must cause any modified files to carry prominent notices
    stating that You changed the files; and

    (c) You must retain, in the Source form of any Derivative Works
    that You distribute, all copyright, patent, trademark, and
    attribution notices from the Source form of the Work,
    excluding those notices that do not pertain to any part of
    the Derivative Works; and

    (d) If the Work includes a "NOTICE" text file as part of its
    distribution, then any Derivative Works that You distribute must
    include a readable copy of the attribution notices contained
    within such NOTICE file, excluding those notices that do not
    pertain to any part of the Derivative Works, in at least one
    of the following places: within a NOTICE text file distributed
    as part of the Derivative Works; within the Source form or
    documentation, if provided along with the Derivative Works; or,
    within a display generated by the Derivative Works, if and
    wherever such third-party notices normally appear. The contents
    of the NOTICE file are for informational purposes only and
    do not modify the License. You may add Your own attribution
    notices within Derivative Works that You distribute, alongside
    or as an addendum to the NOTICE text from the Work, provided
    that such additional attribution notices cannot be construed
    as modifying the License.

    You may add Your own copyright statement to Your modifications and
    may provide additional or different license terms and conditions
    for use, reproduction, or distribution of Your modifications, or
    for any such Derivative Works as a whole, provided Your use,
    reproduction, and distribution of the Work otherwise complies with
    the conditions stated in this License.

5.  Submission of Contributions. Unless You explicitly state otherwise,
    any Contribution intentionally submitted for inclusion in the Work
    by You to the Licensor shall be under the terms and conditions of
    this License, without any additional terms or conditions.
    Notwithstanding the above, nothing herein shall supersede or modify
    the terms of any separate license agreement you may have executed
    with Licensor regarding such Contributions.

6.  Trademarks. This License does not grant permission to use the trade
    names, trademarks, service marks, or product names of the Licensor,
    except as required for reasonable and customary use in describing the
    origin of the Work and reproducing the content of the NOTICE file.

7.  Disclaimer of Warranty. Unless required by applicable law or
    agreed to in writing, Licensor provides the Work (and each
    Contributor provides its Contributions) on an "AS IS" BASIS,
    WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
    implied, including, without limitation, any warranties or conditions
    of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
    PARTICULAR PURPOSE. You are solely responsible for determining the
    appropriateness of using or redistributing the Work and assume any
    risks associated with Your exercise of permissions under this License.

8.  Limitation of Liability. In no event and under no legal theory,
    whether in tort (including negligence), contract, or otherwise,
    unless required by applicable law (such as deliberate and grossly
    negligent acts) or agreed to in writing, shall any Contributor be
    liable to You for damages, including any direct, indirect, special,
    incidental, or consequential damages of any character arising as a
    result of this License or out of the use or inability to use the
    Work (including but not limited to damages for loss of goodwill,
    work stoppage, computer failure or malfunction, or any and all
    other commercial damages or losses), even if such Contributor
    has been advised of the possibility of such damages.

9.  Accepting Warranty or Additional Liability. While redistributing
    the Work or Derivative Works thereof, You may choose to offer,
    and charge a fee for, acceptance of support, warranty, indemnity,
    or other liability obligations and/or rights consistent with this
    License. However, in accepting such obligations, You may act only
    on Your own behalf and on Your sole responsibility, not on behalf
    of any other Contributor, and only if You agree to indemnify,
    defend, and hold each Contributor harmless for any liability
    incurred by, or claims asserted against, such Contributor by reason
    of your accepting any such warranty or additional liability.

END OF TERMS AND CONDITIONS

APPENDIX: How to apply the Apache License to your work.

      To apply the Apache License to your work, attach the following
      boilerplate notice, with the fields enclosed by brackets "[]"
      replaced with your own identifying information. (Don't include
      the brackets!)  The text should be enclosed in the appropriate
      comment syntax for the file format. We also recommend that a
      file or class name and description of purpose be included on the
      same "printed page" as the copyright notice for easier
      identification within third-party archives.

Copyright 2025 OpenAI

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
```

## Runtime dependencies

Installed from npm and not copied into this repository; their licenses ship with the packages.

`sharp` installs a prebuilt libvips for the host platform (`@img/sharp-libvips-*`, LGPL-3.0-or-later) and loads it as a shared library. This repository neither copies nor modifies libvips; replacing it follows the sharp documentation for custom libvips builds.

| Package | License | Used by |
|---|---|---|
| `@agentclientprotocol/sdk` | Apache-2.0 | `packages/test-support/session-snapshot` |
| `@babel/code-frame` | MIT | `packages/boot/hmr`, `packages/kernel/hmr` |
| `@eslint-community/regexpp` | MIT | `packages/boot/app-boot` |
| `@joplin/turndown-plugin-gfm` | MIT | `packages/web/tool-web` |
| `@jridgewell/gen-mapping` | MIT | `packages/typert/generator` |
| `@js-temporal/polyfill` | ISC | `packages/schedule/schedule`, `packages/util/time` |
| `@lexical/history` | MIT | `packages/client/ui-conversation` |
| `@lexical/plain-text` | MIT | `packages/client/ui-conversation` |
| `@lexical/text` | MIT | `packages/client/ui-conversation` |
| `@lexical/utils` | MIT | `packages/client/ui-conversation` |
| `@modelcontextprotocol/client` | Apache-2.0 | `packages/mcp/mcp-client`, `packages/transport/transport-mcp` |
| `@modelcontextprotocol/core` | Apache-2.0 | `packages/mcp/mcp-client` |
| `@modelcontextprotocol/server` | Apache-2.0 | `packages/transport/mcp-game-server` |
| `@octokit/webhooks` | MIT | `packages/experimental/webhook-github` |
| `@opentelemetry/api` | Apache-2.0 | `packages/session/session-telemetry-otel`, `packages/telemetry/otel` |
| `@opentelemetry/core` | Apache-2.0 | `packages/telemetry/otel` |
| `@opentelemetry/otlp-exporter-base` | Apache-2.0 | `packages/telemetry/otel` |
| `@opentelemetry/otlp-transformer` | Apache-2.0 | `packages/telemetry/otel` |
| `@opentelemetry/resources` | Apache-2.0 | `packages/telemetry/otel` |
| `@opentelemetry/sdk-logs` | Apache-2.0 | `packages/telemetry/otel` |
| `@shikijs/langs` | MIT | `packages/client/ui-primitives` |
| `@standard-schema/spec` | MIT | `packages/kernel/kernel`, `packages/kernel/schema` |
| `@tanstack/react-virtual` | MIT | `packages/client/ui-chat`, `packages/client/ui-trajectory`, `packages/client/web`, `packages/experimental/session-inspector` |
| `@testing-library/dom` | MIT | `packages/test-support/client-runtime` |
| `@testing-library/react` | MIT | `packages/test-support/client-runtime` |
| `@vitest/spy` | MIT | `packages/test-support/remote-mock` |
| `@vscode/ripgrep` | MIT | `packages/util/ripgrep` |
| `@xterm/addon-fit` | MIT | `packages/client/ui-sidebar-terminal` |
| `@xterm/addon-serialize` | MIT | `packages/api/terminal-controller` |
| `@xterm/headless` | MIT | `packages/api/terminal-controller`, `packages/terminal/terminal-bash` |
| `@xterm/xterm` | MIT | `packages/client/ui-sidebar-terminal` |
| `acorn` | MIT | `packages/ptc-runtime/ptc-runtime-node` |
| `acorn-walk` | MIT | `packages/ptc-runtime/ptc-runtime-node` |
| `ajv` | MIT | `packages/boot/app-boot` |
| `anser` | MIT | `packages/client/ui-primitives` |
| `birpc` | MIT | `packages/ptc-runtime/ptc-runtime-node` |
| `chokidar` | MIT | `packages/boot/hmr`, `packages/credentials/credentials-local`, `packages/fs/fs-local`, `packages/kernel/hmr`, `packages/skill/skill-filesystem` |
| `clsx` | MIT | `packages/client/ui-attachment`, `packages/client/ui-commands`, `packages/client/ui-conversation`, `packages/client/ui-dockkit`, `packages/client/ui-input-trigger`, `packages/client/ui-model-selection`, `packages/client/ui-permission-presets`, `packages/client/ui-primitives`, `packages/client/ui-schedule`, `packages/client/ui-settings-general`, `packages/client/ui-shortcuts`, `packages/client/ui-sidebar`, `packages/client/ui-sidebar-documentpreview`, `packages/client/ui-sidebar-files`, `packages/client/ui-sidebar-right`, `packages/client/ui-theme`, `packages/client/ui-tool`, `packages/client/ui-user-questions`, `packages/client/ui-workspace` |
| `commander` | MIT | `apps/cli`, `packages/bundle/headless`, `packages/bundle/host-app`, `packages/bundle/sdk-app` |
| `compression` | MIT | `packages/host/webserver` |
| `d3-time` | ISC | `packages/experimental/timeline` |
| `diff` | BSD-3-Clause | `packages/client/ui-primitives`, `packages/client/ui-trajectory`, `packages/deliverables/workspace-changes`, `packages/fs/tool-fs` |
| `eventsource-parser` | MIT | `packages/llm/llm-messages` |
| `execa` | MIT | `packages/test-support/loader-smoke` |
| `fflate` | MIT | `packages/session-query/session-log-export` |
| `fuzzysort` | MIT | `packages/util/text-search` |
| `got` | MIT | `packages/telemetry/otel` |
| `immer` | MIT | `packages/client/store` |
| `ipaddr.js` | MIT | `packages/host/webserver` |
| `js-yaml` | MIT | `packages/test-support/session-snapshot` |
| `katex` | MIT | `packages/client/ui-primitives` |
| `koffi` | MIT | `packages/fs/fs-local`, `packages/native/system`, `packages/sandbox/sandbox-windows-acl`, `packages/session/session-persistence-jsonl`, `packages/session/session-persistence-sqlite`, `packages/subprocess/subprocess-local`, `packages/subprocess/win32-process` |
| `lexical` | MIT | `packages/client/ui-conversation` |
| `mdast-util-from-markdown` | MIT | `packages/client/ui-primitives` |
| `mdast-util-gfm` | MIT | `packages/client/ui-primitives` |
| `mdast-util-math` | MIT | `packages/client/ui-primitives` |
| `micromark-core-commonmark` | MIT | `packages/client/ui-primitives` |
| `micromark-extension-gfm` | MIT | `packages/client/ui-primitives` |
| `micromark-extension-math` | MIT | `packages/client/ui-primitives` |
| `micromark-factory-space` | MIT | `packages/client/ui-primitives` |
| `micromark-util-character` | MIT | `packages/client/ui-primitives` |
| `micromark-util-classify-character` | MIT | `packages/client/ui-primitives` |
| `micromark-util-decode-string` | MIT | `packages/client/ui-primitives` |
| `micromark-util-sanitize-uri` | MIT | `packages/client/ui-primitives` |
| `micromark-util-symbol` | MIT | `packages/client/ui-primitives` |
| `mime` | MIT | `packages/client/ui-file-actions`, `packages/util/file-drag` |
| `mime-types` | MIT | `packages/api/session-controller` |
| `negotiator` | MIT | `packages/host/webserver` |
| `node-addon-require-builtin` | MIT | `packages/boot/app-boot`, `packages/boot/hmr`, `packages/kernel/loader` |
| `node-pty` | MIT | `packages/subprocess/subprocess-local` |
| `open` | MIT | `packages/bundle/web-app` |
| `p-limit` | MIT | `packages/session/session-persistence-jsonl`, `packages/session/session-persistence-sqlite` |
| `picomatch` | MIT | `packages/boot/hmr`, `packages/client/ui-sidebar-right`, `packages/kernel/hmr` |
| `react` | MIT | `packages/client/locale`, `packages/client/ui-action-cards`, `packages/client/ui-agent-presets`, `packages/client/ui-approval`, `packages/client/ui-attachment`, `packages/client/ui-chat`, `packages/client/ui-commands`, `packages/client/ui-context-menu`, `packages/client/ui-conversation`, `packages/client/ui-deliverables`, `packages/client/ui-dockkit`, `packages/client/ui-goal`, `packages/client/ui-input-trigger`, `packages/client/ui-jobs`, `packages/client/ui-layout`, `packages/client/ui-message-feedback`, `packages/client/ui-model-selection`, `packages/client/ui-permission-presets`, `packages/client/ui-primitives`, `packages/client/ui-reference`, `packages/client/ui-renderer`, `packages/client/ui-schedule`, `packages/client/ui-secret-mask`, `packages/client/ui-session-panel`, `packages/client/ui-settings-general`, `packages/client/ui-settings-models`, `packages/client/ui-settings-subagent`, `packages/client/ui-shortcuts`, `packages/client/ui-sidebar`, `packages/client/ui-sidebar-documentpreview`, `packages/client/ui-sidebar-files`, `packages/client/ui-sidebar-right`, `packages/client/ui-sidebar-terminal`, `packages/client/ui-skill`, `packages/client/ui-subagent`, `packages/client/ui-theme`, `packages/client/ui-tool`, `packages/client/ui-trajectory`, `packages/client/ui-user-questions`, `packages/client/ui-workflow-run`, `packages/client/ui-workspace`, `packages/client/web`, `packages/experimental/client-ui-stats`, `packages/experimental/session-inspector`, `packages/experimental/timeline`, `packages/session-query/session-log-export`, `packages/session/message-quotes`, `packages/test-support/client-runtime` |
| `react-dom` | MIT | `packages/client/ui-approval`, `packages/client/ui-attachment`, `packages/client/ui-chat`, `packages/client/ui-conversation`, `packages/client/ui-dockkit`, `packages/client/ui-model-selection`, `packages/client/ui-primitives`, `packages/client/ui-renderer`, `packages/client/ui-schedule`, `packages/client/ui-settings-general`, `packages/client/ui-sidebar-right`, `packages/client/ui-subagent`, `packages/client/web`, `packages/experimental/session-inspector` |
| `resolve.exports` | MIT | `packages/boot/app-boot` |
| `rrule` | BSD-3-Clause | `packages/util/time` |
| `semver` | ISC | `packages/boot/app-boot`, `packages/llm/llm-messages` |
| `sharp` | Apache-2.0 | `packages/attachment/attachment-local` |
| `shiki` | MIT | `packages/client/ui-primitives` |
| `simple-icons` | CC0-1.0 | `packages/client/ui-primitives` |
| `supports-color` | MIT | `packages/kernel/logger-console` |
| `tsx` | MIT | `packages/test-support/loader-smoke` |
| `turndown` | MIT | `packages/web/tool-web` |
| `typescript` | Apache-2.0 | `packages/typert/generator` |
| `undici` | MIT | `packages/util/http-proxy`, `packages/web/web-fetch-http` |
| `use-sync-external-store` | MIT | `packages/client/ui-renderer` |
| `vitest` | MIT | `packages/test-support/client-runtime`, `packages/test-support/session-snapshot` |
| `ws` | MIT | `packages/api/remote-gateway`, `packages/client/attach` |
| `yaml` | ISC | `packages/boot/config-editor`, `packages/client/ui-sidebar-documentpreview`, `packages/credentials/credentials-local`, `packages/kernel/include`, `packages/sandbox/sandbox-windows-acl`, `packages/settings/settings`, `packages/skill/skill-filesystem` |
| `zod` | MIT | `packages/api/job-controller`, `packages/api/remote-access`, `packages/api/session-controller`, `packages/api/settings-controller`, `packages/api/terminal-controller`, `packages/api/workspace-controller`, `packages/api/workspace-files`, `packages/client/connection`, `packages/client/file-upload`, `packages/client/hmr`, `packages/client/ui-conversation`, `packages/client/ui-session-status`, `packages/client/ui-sidebar-right`, `packages/client/ui-trajectory`, `packages/client/web`, `packages/compaction/compaction-basic`, `packages/context/session-reference`, `packages/context/time-context`, `packages/core/agent`, `packages/core/agent-loop`, `packages/core/system-prompt`, `packages/experimental/timeline`, `packages/feedback/command-feedback`, `packages/feedback/message-feedback`, `packages/goal/goal`, `packages/host/plugin-inventory`, `packages/interaction/action-cards`, `packages/interaction/commands`, `packages/interaction/permission-presets`, `packages/interaction/user-approval`, `packages/interaction/user-questions`, `packages/llm/llm`, `packages/llm/llm-retry`, `packages/llm/token-meter`, `packages/mcp/mcp-client`, `packages/mcp/mcp-manager`, `packages/preset/agent-preset-registry`, `packages/sandbox/sandbox-policy`, `packages/schedule/schedule`, `packages/session-query/session-query`, `packages/session/session-persistence-sqlite`, `packages/session/session-projection`, `packages/session/session-projection-cache`, `packages/session/session-stats`, `packages/session/session-title`, `packages/session/session-turn-outline`, `packages/session/working-directory`, `packages/storage/storage-domain`, `packages/subagent/subagent`, `packages/todo/tool-todo`, `packages/typert/protocol`, `packages/typert/registry`, `packages/util/chunked-list`, `packages/web/web`, `packages/workspace/workspace` |
| `zustand` | MIT | `packages/client/store` |
