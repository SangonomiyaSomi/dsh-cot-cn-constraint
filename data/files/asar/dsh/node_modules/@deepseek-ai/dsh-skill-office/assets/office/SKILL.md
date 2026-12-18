---
name: office
description: 创建、读取、编辑和校验 Word、PowerPoint 和 Excel 文件；渲染 Office 文件和 PDF；转换或重新计算。先加载以启用 document_render、document_convert、document_recalculate。
---

# Office 任务

下一步将可使用 `document_render`、`document_convert` 和 `document_recalculate`；如果之后缺少其中某个工具，请再次加载 `office`。随附的 Python 包含用于处理现有 PDF 的 `pypdf`。

- python-docx、python-pptx 和 openpyxl 无法打开旧版 `.doc`、`.ppt` 或 `.xls` 文件；请先用 `document_convert` 转换。
- Word：修改 run 内的文本；给 `paragraph.text` 赋值会丢弃该段落的 run 格式。中文、日文和韩文文本除了 `run.font.name` 外，还需要设置 `w:eastAsia` 字体。
- PowerPoint：python-pptx 无法测量文本是否适合其文本框；请渲染更改后的幻灯片以检查溢出和重叠。
- Excel：openpyxl 写入公式时不会包含计算值；当结果必须显示时，请使用 `document_recalculate`。用 pandas DataFrame 覆盖现有工作簿会丢弃其他工作表、公式和格式。

除非用户要求替换，否则请保留原始文件。
