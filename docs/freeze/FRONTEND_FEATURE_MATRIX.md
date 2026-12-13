# Feature and integration matrix

| Capability | Frontend module and view | Integration state |
| --- | --- | --- |
| Conversations and AI | Workspace · Conversation, Messages, PlanDraft | Proposed services; local draft only |
| Projects | Workspace · Projects, ProjectList | Proposed project service |
| Crawl planning and jobs | Planner, Runs, RunActivity | Typed v1 gateway client and capabilities |
| Extraction schema authoring | PlanDraft · ExtractionSchemaEditor | Recursive, validated local draft; gateway contract does not accept it |
| Browser workflow authoring | PlanDraft · BrowserWorkflowEditor | Domain-schema-aligned, validated local draft; execution remains gated |
| File imports | Workspace · ImportWorkspace, PreviewTable | Proposed imports service |
| Discovery | Workspace · Discovery, Targets | Proposed discovery service |
| Datasets | Results | v1 job results and artifacts; proposed dataset catalog |
| Entity graph and details | Graph · Graph, EntityDetails | Proposed graph and entity services; bounded graph supports branch collapse and evidence |
| Exports | Runs, ExportOptions | v1 JSON export; richer export jobs/configuration proposed |
| Monitoring and settings | System, SettingsForms | v1 monitor and engine settings; writable settings proposed |
| Authentication | Auth, SettingsForms | v1 operator bearer; registration and recovery proposed |
| Notifications | Shell, SettingsForms · Notifications | Proposed notification service |
| Real-time events | eventStream | Bounded event reconciliation foundation; live adapter waits on published streaming contract |

The registry distinguishes current v1 operations from proposed integrations. Local drafts are not sent through unsupported gateway fields. Live verification applies only to v1 operations exercised by the test report.
