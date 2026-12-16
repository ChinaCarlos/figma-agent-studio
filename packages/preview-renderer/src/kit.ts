import React from "react";
import * as ReactDOM from "react-dom";
import moment from "moment";
import * as local from "antd";
const fallback = {
  Alert: local.Alert,
  AutoComplete: local.AutoComplete,
  Badge: local.Badge,
  Button: local.Button,
  Collapse: local.Collapse,
  DatePicker: local.DatePicker,
  Dropdown: local.Dropdown,
  Input: local.Input,
  Popconfirm: local.Popconfirm,
  Popover: local.Popover,
  Progress: local.Progress,
  Select: local.Select,
  Slider: local.Slider,
  Tag: local.Tag,
  TimePicker: local.TimePicker,
  Tooltip: local.Tooltip,
  Modal: local.Modal,
  Empty: local.Empty,
  Spin: local.Spin,
  Upload: local.Upload,
  Radio: local.Radio,
  Checkbox: local.Checkbox,
  InputNumber: local.InputNumber,
  Switch: local.Switch,
  Table: local.Table,
  Form: local.Form,
  ConfigProvider: local.ConfigProvider,
  Result: local.Result,
};
export let {
  Alert,
  AutoComplete,
  Badge,
  Button,
  Collapse,
  DatePicker,
  Dropdown,
  Input,
  Popconfirm,
  Popover,
  Progress,
  Select,
  Slider,
  Tag,
  TimePicker,
  Tooltip,
  Modal,
  Empty,
  Spin,
  Upload,
  Radio,
  Checkbox,
  InputNumber,
  Switch,
  Table,
  Form,
  ConfigProvider,
  Result,
} = fallback;
let kit = fallback;
const nonce = (document.currentScript as HTMLScriptElement | null)?.nonce;
const env = window as Window & {
  antd?: typeof fallback & { version: string };
  icons?: Record<string, React.ComponentType>;
};
let pending: Promise<void> | undefined;
function load(src: string, hash: string) {
  return new Promise<boolean>((resolve) => {
    const script = document.createElement("script");
    script.crossOrigin = "anonymous";
    script.referrerPolicy = "no-referrer";
    script.integrity = "sha384-" + hash;
    script.nonce = nonce ?? "";
    const timeout = window.setTimeout(() => {
      script.remove();
      resolve(false);
    }, 4500);
    function finish(ok: boolean) {
      clearTimeout(timeout);
      resolve(ok);
    }
    script.onload = () => finish(true);
    script.onerror = () => finish(false);
    script.src = src;
    document.head.append(script);
  });
}
// Both UMD libraries use the renderer's React instance. Never mix hook runtimes.
export function prepareOP(live: boolean) {
  return (pending ??= (async () => {
    if (!live || !nonce || navigator.onLine === false) {
      document.body.dataset.antd = "local";
      document.body.dataset.icons = "local";
      return;
    }
    Object.assign(window, { React, ReactDOM, moment });
    const [antd, icons] = await Promise.all([
      load(
        "https://cdn.jsdelivr.net/npm/antd@4.24.16/dist/antd-with-locales.min.js",
        "E9rDlFv9p4T3VOJj8oINudFGF+yHnWG1WTLcCaYKGhg07/vv3Fm6HC/CoecuNstj",
      ),
      load(
        "https://cdn.jsdelivr.net/npm/@ant-design/icons@4.8.3/dist/index.umd.min.js",
        "XdZ9aNKZ3UCvM8RbZVmIsn33jMZurhJYV+lZJw2NvO5KoPU7UauTOxJSpnjSOBIW",
      ),
    ]);
    if (
      antd &&
      env.antd?.version === "4.24.16" &&
      Object.keys(fallback).every((k) => k in env.antd!)
    )
      kit = env.antd;
    ({
      Alert,
      AutoComplete,
      Badge,
      Button,
      Collapse,
      DatePicker,
      Dropdown,
      Input,
      Popconfirm,
      Popover,
      Progress,
      Select,
      Slider,
      Tag,
      TimePicker,
      Tooltip,
      Modal,
      Empty,
      Spin,
      Upload,
      Radio,
      Checkbox,
      InputNumber,
      Switch,
      Table,
      Form,
      ConfigProvider,
      Result,
    } = kit);
    document.body.dataset.antd = kit === fallback ? "local" : "cdn";
    document.body.dataset.icons =
      icons && env.icons?.SearchOutlined ? "cdn" : "local";
  })());
}
export function icon(name: string) {
  return document.body.dataset.icons === "cdn" &&
    /^[A-Z][a-zA-Z0-9]+(?:Outlined|Filled|TwoTone)$/.test(name) &&
    env.icons &&
    Object.hasOwn(env.icons, name)
    ? env.icons[name]
    : undefined;
}
