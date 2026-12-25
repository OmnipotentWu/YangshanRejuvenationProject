/* 仰山档案站 · Sveltia CMS 自定义控件：带「自动编号」按钮的编号输入框 */
(function () {
  "use strict";

  function getReact() {
    return window.__SVELTIA_CMS_REACT__ || window.React || null;
  }

  function getToken() {
    try {
      var raw = window.localStorage.getItem("sveltia-cms.user");
      var data = raw ? JSON.parse(raw) : null;
      return data && typeof data.token === "string" ? data.token : "";
    } catch (e) {
      return "";
    }
  }

  function timeoutSignal(ms) {
    return typeof AbortSignal !== "undefined" && AbortSignal.timeout
      ? AbortSignal.timeout(ms)
      : undefined;
  }

  var backendInfoPromise = null;
  function getBackendInfo() {
    if (!backendInfoPromise) {
      var url = new URL("./config.yml", window.location.href).href;
      backendInfoPromise = fetch(url, { cache: "no-store" })
        .then(function (res) {
          if (!res.ok) throw new Error("读取后台 config.yml 失败（HTTP " + res.status + "）");
          return res.text();
        })
        .then(function (text) {
          var repo = (/^\s*repo:\s*['"]?([^\s'"]+\/[^\s'"]+)['"]?\s*$/m.exec(text) || [])[1];
          var branch = (/^\s*branch:\s*['"]?([^\s'"]+)['"]?\s*$/m.exec(text) || [])[1] || "main";
          if (!repo) throw new Error("config.yml 中未找到 backend.repo");
          return { repo: repo, branch: branch };
        })
        .catch(function (err) {
          backendInfoPromise = null;
          throw err;
        });
    }
    return backendInfoPromise;
  }

  function apiFetch(url, token, raw) {
    var headers = {
      Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json",
    };
    if (token) headers.Authorization = "Bearer " + token;
    return fetch(url, { headers: headers, signal: timeoutSignal(20000) }).then(function (res) {
      if (res.status === 401 && token) {
        var plainHeaders = { Accept: headers.Accept };
        return fetch(url, { headers: plainHeaders, signal: timeoutSignal(20000) });
      }
      return res;
    });
  }

  function fetchTextOk(promise) {
    return promise.then(
      function (res) {
        return res.ok ? res.text() : Promise.reject(new Error("HTTP " + res.status));
      },
      function (err) {
        return Promise.reject(err);
      }
    );
  }

  function fetchFileText(item, token) {
    var jobs = [];
    if (item.download_url) {
      jobs.push(
        fetchTextOk(fetch(item.download_url, { signal: timeoutSignal(12000) }))
      );
    }
    if (item.url) {
      jobs.push(
        fetchTextOk(apiFetch(item.url, token, true))
      );
    }
    if (!jobs.length) return Promise.resolve("");
    if (typeof Promise.any === "function") {
      return Promise.any(jobs).catch(function () {
        return "";
      });
    }
    return jobs[0].catch(function () {
      return jobs[1] || Promise.resolve("");
    });
  }

  function matchPrefixNumbers(value, prefix) {
    if (!value) return [];
    var esc = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    var re = new RegExp("^" + esc + "(\\d+)$", "i");
    var m = re.exec(String(value).trim());
    return m ? [parseInt(m[1], 10)] : [];
  }

  function numbersFromContent(text, prefix) {
    if (!text) return [];
    var fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
    if (!fm) return [];
    var m = /^no:\s*['"]?([^'"\r\n#]+?)['"]?\s*$/m.exec(fm[1]);
    return m ? matchPrefixNumbers(m[1], prefix) : [];
  }

  function mapPool(items, size, fn) {
    var results = new Array(items.length);
    var cursor = 0;
    function worker() {
      if (cursor >= items.length) return Promise.resolve();
      var i = cursor++;
      return Promise.resolve(fn(items[i])).then(
        function (val) {
          results[i] = val;
          return worker();
        },
        function () {
          results[i] = [];
          return worker();
        }
      );
    }
    var workers = [];
    for (var k = 0; k < Math.min(size, items.length); k++) workers.push(worker());
    return Promise.all(workers).then(function () {
      return results;
    });
  }

  function fetchListJson(url, token, attempt) {
    return apiFetch(url, token, false)
      .then(function (res) {
        if (res.status === 404) return [];
        if (!res.ok) {
          var limited = res.headers.get("x-ratelimit-remaining") === "0";
          if ((limited || res.status === 429 || res.status >= 500) && attempt < 2) {
            return new Promise(function (resolve) {
              setTimeout(function () {
                resolve(fetchListJson(url, token, attempt + 1));
              }, 1000 * (attempt + 1));
            });
          }
          return res
            .json()
            .catch(function () {
              return {};
            })
            .then(function (body) {
              var detail = body && body.message ? body.message : "";
              var msg = detail || "HTTP " + res.status;
              if (limited) {
                msg = "GitHub API 匿名访问频率超限：请确认已登录后台后重试（登录账号额度更高）";
              }
              throw new Error(msg);
            });
        }
        return res.json();
      })
      .catch(function (err) {
        if (err && /^GitHub API|^Bad |^Not Found/.test(err.message || "")) throw err;
        if (attempt < 2) {
          return new Promise(function (resolve) {
            setTimeout(function () {
              resolve(fetchListJson(url, token, attempt + 1));
            }, 1000 * (attempt + 1));
          });
        }
        throw err;
      });
  }

  function findNextNumber(prefix, folder) {
    return Promise.all([getBackendInfo()]).then(function (arr) {
      var info = arr[0];
      var token = getToken();
      var folderPath = folder
        .split("/")
        .map(encodeURIComponent)
        .join("/");
      var listUrl =
        "https://api.github.com/repos/" +
        info.repo +
        "/contents/" +
        folderPath +
        "?ref=" +
        encodeURIComponent(info.branch);

      return fetchListJson(listUrl, token, 0)
        .then(function (items) {
          if (!Array.isArray(items)) return [];
          var files = items.filter(function (it) {
            return it && it.type === "file" && /\.md$/i.test(it.name);
          });
          return mapPool(files, 8, function (item) {
            var stem = item.name.replace(/\.md$/i, "");
            var stemNums = matchPrefixNumbers(stem, prefix);
            return fetchFileText(item, token).then(function (text) {
              return stemNums.concat(numbersFromContent(text, prefix));
            });
          });
        })
        .then(function (nested) {
          var max = 0;
          nested.forEach(function (nums) {
            (nums || []).forEach(function (n) {
              if (Number.isFinite(n) && n > max) max = n;
            });
          });
          return { max: max, next: formatNo(prefix, max + 1) };
        });
    });
  }

  function formatNo(prefix, num) {
    var s = String(num);
    while (s.length < 3) s = "0" + s;
    return prefix + s;
  }

  var COLLECTION_FALLBACKS = {
    anomaly: { folder: "content/anomaly", prefix: "YS-M-" },
    person: { folder: "content/person", prefix: "YS-P-" },
    faction: { folder: "content/faction", prefix: "YS-F-" },
    lore: { folder: "content/lore", prefix: "YS-L-" },
    cihai: { folder: "content/cihai", prefix: "YS-C-" },
    gallery: { folder: "content/gallery", prefix: "YS-G-" },
  };

  function getFieldProp(field, key) {
    if (!field) return undefined;
    if (typeof field.get === "function") return field.get(key);
    return field[key];
  }

  function currentCollectionName() {
    var m = /#\/collections\/([^/?#]+)/.exec(window.location.hash || "");
    return m ? decodeURIComponent(m[1]) : "";
  }

  function resolveWidgetConfig(field) {
    var collName = currentCollectionName();
    var fb = collName && COLLECTION_FALLBACKS[collName];

    var prefix = getFieldProp(field, "prefix");
    var folder = getFieldProp(field, "folder");

    if (!prefix) {
      var hint = getFieldProp(field, "hint");
      var m = hint && /([A-Za-z]+-[A-Za-z]+-)/.exec(hint);
      if (m) prefix = m[1].toUpperCase();
    }
    if (!prefix && fb) prefix = fb.prefix;
    if (!folder && fb) folder = fb.folder;
    if (!folder && collName) folder = "content/" + collName;

    return { prefix: prefix ? String(prefix) : "", folder: folder ? String(folder) : "" };
  }

  function derivePrefix(field) {
    return resolveWidgetConfig(field).prefix;
  }

  function register() {
    var React = getReact();
    if (!window.CMS || !React || !React.Component) return false;
    var h = React.createElement;

    class AutoNoControl extends React.Component {
      constructor(props) {
        super(props);
        this.state = { loading: false, message: "", isError: false };
        this.handleClick = this.handleClick.bind(this);
        this.handleInput = this.handleInput.bind(this);
      }

      handleInput(e) {
        if (typeof this.props.onChange === "function") {
          this.props.onChange(e.target.value);
        }
      }

      handleClick() {
        if (this.state.loading) return;
        var cfg = resolveWidgetConfig(this.props.field || {});
        var prefix = cfg.prefix;
        var folder = cfg.folder;
        var self = this;

        if (!prefix || !folder) {
          this.setState({
            loading: false,
            message: "自动编号未配置完整（缺少 prefix 或 folder）",
            isError: true,
          });
          return;
        }

        this.setState({ loading: true, message: "正在查询线上已有编号…", isError: false });
        findNextNumber(prefix, folder)
          .then(function (res) {
            if (typeof self.props.onChange === "function") self.props.onChange(res.next);
            self.setState({
              loading: false,
              message:
                res.max > 0
                  ? "当前最大编号为 " + formatNo(prefix, res.max) + "，已填入下一个编号"
                  : "暂未找到已有编号，已从首个编号开始填入",
              isError: false,
            });
          })
          .catch(function (err) {
            self.setState({
              loading: false,
              message: "自动编号失败：" + (err && err.message ? err.message : String(err)),
              isError: true,
            });
          });
      }

      render() {
        var props = this.props;
        var state = this.state;
        var field = props.field || {};
        var value = props.value == null ? "" : String(props.value);
        var prefix = derivePrefix(field);

        var inputStyle = {
          flex: "1 1 auto",
          minWidth: 0,
          fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
        };
        var btnStyle = {
          flex: "0 0 auto",
          padding: "0 14px",
          border: "1px solid rgba(128, 128, 128, 0.45)",
          borderRadius: "4px",
          background: "rgba(128, 128, 128, 0.14)",
          color: "inherit",
          fontSize: "inherit",
          lineHeight: "1.4",
          cursor: state.loading ? "wait" : "pointer",
          whiteSpace: "nowrap",
          opacity: state.loading ? 0.65 : 1,
        };

        var children = [
          h("input", {
            key: "input",
            id: props.forID || undefined,
            type: "text",
            className: props.classNameWrapper || undefined,
            style: inputStyle,
            value: value,
            placeholder: prefix ? formatNo(prefix, 1) : "",
            onChange: this.handleInput,
            "aria-label": getFieldProp(field, "label") || getFieldProp(field, "name") || "编号",
          }),
          h(
            "button",
            {
              key: "button",
              type: "button",
              style: btnStyle,
              disabled: state.loading,
              onClick: this.handleClick,
            },
            state.loading ? "查询中…" : "自动编号"
          ),
        ];

        return h(
          "div",
          { style: { display: "flex", flexDirection: "column", width: "100%" } },
          h(
            "div",
            { style: { display: "flex", alignItems: "stretch", gap: "8px", width: "100%" } },
            children
          ),
          state.message
            ? h(
                "div",
                {
                  key: "status",
                  style: {
                    marginTop: "4px",
                    fontSize: "12px",
                    lineHeight: "1.4",
                    color: state.isError ? "#ef4444" : "#22c55e",
                  },
                },
                state.message
              )
            : null
        );
      }
    }

    class AutoNoPreview extends React.Component {
      render() {
        var v = this.props.value != null ? this.props.value : this.props.currentValue;
        return h("span", { style: { fontFamily: "ui-monospace, monospace" } }, v || "");
      }
    }

    window.CMS.registerWidget("auto-no", AutoNoControl, AutoNoPreview);
    return true;
  }

  if (!register()) {
    var tries = 0;
    var timer = setInterval(function () {
      tries++;
      if (register() || tries > 50) clearInterval(timer);
    }, 100);
  }
})();
