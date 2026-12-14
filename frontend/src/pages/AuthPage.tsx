import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Card, Form, Input, Typography } from 'antd';
import { api, type Config, errorText, post } from '../api';

export default function AuthPage({ onSuccess }: { onSuccess: () => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const { data: config } = useQuery({ queryKey: ['config'], queryFn: () => api<Config>('/config') });
  async function submit(values: { email: string; password: string; invite_code?: string }) {
    setPending(true); setError('');
    try { await post(`/auth/${mode}`, values); onSuccess(); }
    catch (error) { setError(errorText(error)); }
    finally { setPending(false); }
  }
  return <div className="auth-layout">
    <section className="auth-intro">
      <span className="eyebrow">JOB RESUME AI</span>
      <h1>你的经历，<br />值得被看见。</h1>
      <p>从一份真实简历出发，针对目标岗位整理表达。<br />每处改写有据可查，最终决定权始终在你。</p>
      <div className="intro-steps"><span>01 上传与确认</span><span>02 定制与对照</span><span>03 编辑与导出</span></div>
    </section>
    <Card className="auth-card">
      <Typography.Title level={3}>{mode === 'login' ? '欢迎回来' : '创建账号'}</Typography.Title>
      <Typography.Paragraph type="secondary">开始你的简历工作台</Typography.Paragraph>
      {error && <Alert type="error" showIcon message={error} className="space-bottom" />}
      <Form layout="vertical" onFinish={submit} requiredMark={false}>
        <Form.Item label="邮箱" name="email" rules={[{ required: true, type: 'email', message: '请输入有效邮箱' }]}>
          <Input autoComplete="email" maxLength={254} />
        </Form.Item>
        <Form.Item label="密码" name="password" rules={[{ required: true, min: 10, max: 128, message: '密码需10～128个字符' }]}>
          <Input.Password autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
        </Form.Item>
        {mode === 'register' && config?.invite_required && <Form.Item label="邀请码" name="invite_code" rules={[{ required: true }]}><Input /></Form.Item>}
        <Button type="primary" htmlType="submit" block size="large" loading={pending}>
          {mode === 'login' ? '登录' : '注册并进入'}
        </Button>
      </Form>
      {config?.registration_enabled && <Button type="link" block onClick={() => {
        setMode(mode === 'login' ? 'register' : 'login'); setError('');
      }}>{mode === 'login' ? '还没有账号？创建账号' : '已有账号？去登录'}</Button>}
      <p className="muted small">请勿上传身份证号等与求职无关的敏感资料。生成前会再次确认模型数据发送。</p>
    </Card>
  </div>;
}
