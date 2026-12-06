# dify 表结构：RAG 管道与模板

> 表由 SQLAlchemy 2.0 声明式模型定义（api/models/*.py 的 mapped_column），本文件逐列照录模型声明，由 `scripts/extract/ai-platform-dify.mjs` 从源码提取，不做概括；生产库的实际结构由 Alembic 迁移链演进，与模型的列级差异由提取脚本的交叉校验报告。 [1]

> 基线：langgenius/dify @ c352bd2（修改版 Apache 2.0；GitHub tarball 只读快照）。`路径:行号` 相对仓库根目录，只对该 commit 有效。

本子域 5 张表。全部业务表见[全景](../object-map.md)。

怎么读：

- **列名与字段名**：列名默认等于模型类里的 Python 属性名；个别列显式改名（私有属性映射公开列，如 `_features` → `features`），「Python 字段」列照录属性名。
- **类型**：照录 `mapped_column(...)` 的类型实参写法。自定义类型是 api/models/types.py 里的 TypeDecorator，方言映射照录自它的 `load_dialect_impl`：`StringUUID` 在 PostgreSQL 建为 `UUID`、其余库 `CHAR(36)`；`LongText` 建为 `TEXT`（MySQL `LONGTEXT`）；`EnumText(枚举, length=N)` 建为 `VARCHAR(N)`，不传 length 时取 `max(最长枚举值长度, 20)`；`AdjustedJSON` 在 PostgreSQL 建为 `JSONB`、其余库 `JSON`；`FrozenPydanticModelColumn` 建为 `TEXT`（MySQL `LONGTEXT`）。
- **可空性**：SQLAlchemy 2.0 由注解决定——`Mapped[str | None]` 可空，`Mapped[str]`、`Mapped[Any]` 非空（锁定的 SQLAlchemy 2.0.49 orm/properties.py：`nullable = includes_none(annotation)`），显式 `nullable=` 实参覆盖两者；「非空」按生效结果写。未写类型实参的列按注解推导类型，本项目仅两处 `Mapped[int]` → `Integer`，在类型格标注。
- **约束与默认值**：主键、唯一约束的名称照录 `__table_args__`；未显式命名的按 api/models/engine.py 的命名约定派生（`uq_<表>_<首列>_key`、`<表>_pkey`）。默认值区分两端：Python 端（`insert_default` / 非 None 的 `default` / `default_factory`，构造或 insert 时应用）写「默认 `表达式`（Python 端）」；数据库端（`server_default`，进 DDL）写「数据库端默认 `表达式`」；`default=None` 只做 dataclass 占位，不产生默认。「更新时刷新」是 `onupdate=`，UPDATE 时执行，不进 DDL。
- **索引**：来自 `__table_args__` 的 `sa.Index` / `Index` / `adjusted_json_index(...)`（后者仅在 PostgreSQL 生成 GIN，其他方言该索引为 None）。未显式命名的索引按 api/models/engine.py 的命名约定派生为 `表_列0_列N_idx`（只有纯列参与命名，`sa.desc(...)` 之类的表达式列不参与，SQLAlchemy 2.0.49 sql/naming.py 的 `column_0_N_name` 取 `const.columns` 的名字）；唯一约束由唯一索引支撑，成员列在「索引」格标出；复合、带条件（`postgresql_where`）的在「索引明细」展开。模型里的 relationship() 不建列，在表尾单独列出。

## pipelines

来源：`api/models/dataset.py:1078-1102`（模型类 `Pipeline`），11 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`pipeline_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | — | — |
| `name` | `name` | `sa.String(255)` | 非空 | — | — |
| `description` | `description` | `LongText` | 非空；默认 `sa.text("''")`（Python 端） | — | — |
| `workflow_id` | `workflow_id` | `StringUUID` | — | — | — |
| `is_public` | `is_public` | `sa.Boolean` | 非空；默认 `False`（Python 端） | — | — |
| `is_published` | `is_published` | `sa.Boolean` | 非空；默认 `False`（Python 端） | — | — |
| `created_by` | `created_by` | `StringUUID` | — | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_by` | `updated_by` | `StringUUID` | — | — | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

## pipeline_built_in_templates

来源：`api/models/dataset.py:1016-1042`（模型类 `PipelineBuiltInTemplate`），13 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`pipeline_built_in_template_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `name` | `name` | `sa.String(255)` | 非空 | — | — |
| `description` | `description` | `LongText` | 非空 | — | — |
| `chunk_structure` | `chunk_structure` | `sa.String(255)` | 非空 | — | — |
| `icon` | `icon` | `sa.JSON` | 非空 | — | — |
| `yaml_content` | `yaml_content` | `LongText` | 非空 | — | — |
| `copyright` | `copyright` | `sa.String(255)` | 非空 | — | — |
| `privacy_policy` | `privacy_policy` | `sa.String(255)` | 非空 | — | — |
| `position` | `position` | `sa.Integer` | 非空 | — | — |
| `install_count` | `install_count` | `sa.Integer` | 非空 | — | — |
| `language` | `language` | `sa.String(255)` | 非空 | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

## pipeline_customized_templates

来源：`api/models/dataset.py:1045-1075`（模型类 `PipelineCustomizedTemplate`），14 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`pipeline_customized_template_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空 | `pipeline_customized_template_tenant_idx` | — |
| `name` | `name` | `sa.String(255)` | 非空 | — | — |
| `description` | `description` | `LongText` | 非空 | — | — |
| `chunk_structure` | `chunk_structure` | `sa.String(255)` | 非空 | — | — |
| `icon` | `icon` | `sa.JSON` | 非空 | — | — |
| `position` | `position` | `sa.Integer` | 非空 | — | — |
| `yaml_content` | `yaml_content` | `LongText` | 非空 | — | — |
| `install_count` | `install_count` | `sa.Integer` | 非空 | — | — |
| `language` | `language` | `sa.String(255)` | 非空 | — | — |
| `created_by` | `created_by` | `StringUUID` | 非空 | — | — |
| `updated_by` | `updated_by` | `StringUUID` | — | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

## pipeline_recommended_plugins

来源：`api/models/dataset.py:1127-1148`（模型类 `PipelineRecommendedPlugin`），8 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`pipeline_recommended_plugin_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `plugin_id` | `plugin_id` | `LongText` | 非空 | — | — |
| `provider_name` | `provider_name` | `LongText` | 非空 | — | — |
| `type` | `type` | `sa.String(50)` | 非空；数据库端默认 `sa.text("'tool'")` | — | — |
| `position` | `position` | `sa.Integer` | 非空；默认 `0`（Python 端） | — | — |
| `active` | `active` | `sa.Boolean` | 非空；默认 `True`（Python 端） | — | — |
| `created_at` | `created_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_at` | `updated_at` | `sa.DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

## customized_snippets

来源：`api/models/snippet.py:26-84`（模型类 `CustomizedSnippet`），15 列。

| 列 | Python 字段 | 类型 | 约束与默认值 | 索引 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | `StringUUID` | 主键（`customized_snippet_pkey`）；非空；默认 `lambda: str(uuidv7())`（Python 端） | — | — |
| `tenant_id` | `tenant_id` | `StringUUID` | 非空；默认 `cast(str, None)`（Python 端） | `customized_snippet_tenant_idx` | — |
| `name` | `name` | `String(255)` | 非空；默认 `cast(str, None)`（Python 端） | — | — |
| `description` | `description` | `LongText` | — | — | — |
| `type` | `type` | `String(50)` | 非空；默认 `cast(str, None)`（Python 端）；数据库端默认 `sa.text("'node'")` | — | — |
| `workflow_id` | `workflow_id` | `StringUUID` | — | — | — |
| `is_published` | `is_published` | `sa.Boolean` | 非空；默认 `cast(bool, None)`（Python 端）；数据库端默认 `sa.false()` | — | — |
| `version` | `version` | `sa.Integer` | 非空；默认 `cast(int, None)`（Python 端）；数据库端默认 `sa.text("1")` | — | — |
| `use_count` | `use_count` | `sa.Integer` | 非空；默认 `cast(int, None)`（Python 端）；数据库端默认 `sa.text("0")` | — | — |
| `icon_info` | `icon_info` | `AdjustedJSON` | — | — | — |
| `input_fields` | `input_fields` | `LongText` | — | — | — |
| `created_by` | `created_by` | `StringUUID` | — | — | — |
| `created_at` | `created_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()` | — | — |
| `updated_by` | `updated_by` | `StringUUID` | — | — | — |
| `updated_at` | `updated_at` | `DateTime` | 非空；数据库端默认 `func.current_timestamp()`；更新时刷新 `func.current_timestamp()` | — | — |

## 来源

- [1] [oss] langgenius/dify（修改版 Apache 2.0：附加多租户运营与 LOGO 条款，其余遵循 Apache 2.0）commit `c352bd2` 的 `api/models/`：各表的「来源」行给出模型类定义所在的文件与行号。列继承：`id`、`created_at`、`updated_at` 三列可继承自 DefaultFieldsMixin（`api/models/base.py:27-53`）、DefaultFieldsDCMixin（`api/models/base.py:60-90`）、AgentDefaultFieldsDCMixin（`api/models/agent.py:155-180`），继承它们的表在表注里写明。 可空性、默认值语义按 SQLAlchemy 2.0.49（`api/uv.lock` 锁定）的 `orm/properties.py` 移植，类型方言映射在 `api/models/types.py`，约束命名约定在 `api/models/engine.py`。
