import { Button, Collapse, Drawer, Flex, Input, Space } from 'antd';
import { useI18n } from '../i18n';
import type { ResumeDocument } from '../resumeDocument';
import { CheckCircleIcon, EditPenIcon, SparklesIcon } from './Icons';
import StructuredResumeEditor from './StructuredResumeEditor';

export default function ResumeDetailDrawer({
  open,
  onClose,
  title,
  onTitleChange,
  document,
  onDocumentChange,
  rawContent,
  onRawContentChange,
  canRecognizeRaw,
  onRecognizeRaw,
  isFormalSaved,
  statusText,
  savingFormal,
  disabled,
  onSaveFormal,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  onTitleChange: (value: string) => void;
  document: ResumeDocument;
  onDocumentChange: (value: ResumeDocument) => void;
  rawContent: string;
  onRawContentChange: (value: string) => void;
  canRecognizeRaw: boolean;
  onRecognizeRaw: () => void;
  isFormalSaved: boolean;
  statusText: string;
  savingFormal: boolean;
  disabled: boolean;
  onSaveFormal: () => void;
}) {
  const { pick } = useI18n();
  return (
    <Drawer
      rootClassName="resume-detail-drawer"
      placement="right"
      width={680}
      styles={{ wrapper: { maxWidth: '92vw' } }}
      open={open}
      onClose={onClose}
      title={
        <Flex align="center" justify="space-between" gap={12} style={{ paddingRight: 8 }}>
          <span className="icon-label"><EditPenIcon size={15} className="icon-indigo" />{pick('编辑简历明细', 'Edit Resume Details')}</span>
          <span className="pane-status">
            <span className={`pane-dot ${isFormalSaved ? 'is-ready' : 'is-draft'}`} aria-hidden="true" />
            <span className={`pane-status-text ${isFormalSaved ? 'is-ready' : 'is-draft'}`}>
              {isFormalSaved ? pick('已保存正式版本', 'Confirmed Version Saved') : statusText}
            </span>
          </span>
        </Flex>
      }
      footer={
        <Flex align="center" justify="space-between" gap={12} wrap="wrap">
          <span className="muted small">{pick('停止编辑约 1 秒自动暂存草稿；用于 AI 定制前请保存为正式版本。', 'Auto-saves draft ~1s after typing; save as confirmed version before AI tailoring.')}</span>
          <Space size={8}>
            <Button onClick={onClose} disabled={savingFormal}>{pick('收起抽屉', 'Close')}</Button>
            <Button
              type="primary"
              icon={<CheckCircleIcon size={13} />}
              onClick={onSaveFormal}
              loading={savingFormal}
              disabled={disabled && !savingFormal}
            >
              {pick('保存为正式版本', 'Save Confirmed Version')}
            </Button>
          </Space>
        </Flex>
      }
    >
      <label className="structured-paragraph" style={{ marginTop: 0 }}>
        {pick('简历名称', 'Resume Title')}
        <Input
          aria-label={pick('抽屉简历名称', 'Drawer Resume Title')}
          value={title}
          maxLength={120}
          disabled={disabled}
          onChange={(event) => onTitleChange(event.target.value)}
        />
      </label>

      <div className="space-top">
        <StructuredResumeEditor
          value={document}
          disabled={disabled}
          onChange={onDocumentChange}
        />
      </div>

      <Collapse
        className="space-top"
        items={[
          {
            key: 'raw',
            label: pick('查看上传原文 / 粘贴原文', 'View Uploaded / Pasted Raw Text'),
            children: (
              <>
                <p className="muted small">
                  {pick(
                    '原文与结构化表单分开保存。修改原文后可在「上传解析」勾选隐私授权并重新识别；不会提前覆盖正式版本。',
                    'Raw text is stored separately from structured fields. After editing, check consent under Upload & Parse to re-extract without overwriting your confirmed version.',
                  )}
                </p>
                <Input.TextArea
                  aria-label={pick('确认简历文本（也可直接粘贴）', 'Confirmed resume raw text')}
                  value={rawContent}
                  rows={6}
                  maxLength={25000}
                  disabled={disabled}
                  onChange={(event) => onRawContentChange(event.target.value)}
                />
                <Button
                  className="space-top btn-ai-glow"
                  icon={<SparklesIcon size={13} />}
                  disabled={disabled || !canRecognizeRaw}
                  onClick={onRecognizeRaw}
                >
                  {pick('重新识别并填写表单', 'Re-extract & Fill Form')}
                </Button>
              </>
            ),
          },
        ]}
      />
    </Drawer>
  );
}
