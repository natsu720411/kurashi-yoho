"""Weekly read-only Google Search Console / GA4 audit for くらし予報."""
import json, os, sys
from datetime import datetime, timedelta, date
from pathlib import Path
from collections import defaultdict
from urllib.parse import quote, urlparse
from subprocess import run as process_run, TimeoutExpired
from urllib.request import Request as HttpRequest, urlopen
from urllib.error import HTTPError, URLError
from zoneinfo import ZoneInfo

SITE="https://kurashi-yoho.vercel.app/"
HOST="kurashi-yoho.vercel.app"
EVENTS=("page_view","comparison_sample_preview","comparison_article_click","legacy_calculator_input_start","comparison_tool_view","comparison_input_start","comparison_calculation_complete","comparison_result_copy","comparison_history_saved","comparison_scenario_complete","comparison_result_image_download","comparison_result_image_share","comparison_deep_link_click","comparison_inputs_cleared")
TOOLS={"/moving-value-calculator/":"引っ越し","/repair-or-replace-calculator/":"家電","/car-or-no-car-calculator/":"車"}
def windows(today=None):
    today=today or datetime.now(ZoneInfo("Asia/Tokyo")).date()
    end=today-timedelta(days=3)
    start=end-timedelta(days=27)
    prev_end=start-timedelta(days=1)
    return ((start,end),(prev_end-timedelta(days=27),prev_end))
def number(x):
    try:return float(x)
    except (ValueError,TypeError):return 0.
def totals(response):
    rows=response.get("rows") or []
    r=rows[0] if rows else {}
    return {k:number(r.get(k)) for k in ("clicks","impressions","ctr","position")}
def indexed(response):
    return {tuple(map(str,row.get("keys") or [])):{k:number(row.get(k)) for k in ("clicks","impressions","ctr","position")}
            for row in response.get("rows") or [] if row.get("keys")}
def candidates(current, previous):
    out=[]
    for keys,now in current.items():
        before=previous.get(keys,{"impressions":0})
        impr=now["impressions"];pos=now["position"]
        if impr<60 or not 5<=pos<=20:continue
        increase=impr-before["impressions"]>=30 and impr>=1.5*max(1,before["impressions"])
        low_ctr=now["ctr"]*100<(2 if pos<=10 else 1)
        if increase or low_ctr:out.append((keys,now,before,"低CTR" if low_ctr else "表示増加"))
    return sorted(out,key=lambda x:-x[1]["impressions"])[:8]
def table(headers, rows):
    return "| "+" | ".join(headers)+" |\n| "+" | ".join(["---"]*len(headers))+" |\n"+"\n".join("| "+" | ".join(map(str,r))+" |" for r in rows)+"\n"
def overview(current,previous):
    return table(["指標","直近28日","前28日"],[
        ["クリック数",round(current["clicks"]),round(previous["clicks"])],
        ["表示回数",round(current["impressions"]),round(previous["impressions"])],
        ["CTR",f'{current["ctr"]*100:.2f}%',f'{previous["ctr"]*100:.2f}%'],
        ["平均掲載順位",f'{current["position"]:.1f}',f'{previous["position"]:.1f}']])
def report_top(current,previous):
    if not current:return "この期間の表示データはありません。\n"
    rows=[]
    for key,val in sorted(current.items(),key=lambda x:-x[1]["impressions"])[:8]:
        before=previous.get(key,{"impressions":0})
        rows.append([" × ".join(key).replace("|","/"),int(val["clicks"]),int(val["impressions"]),int(before["impressions"]),f'{val["ctr"]*100:.1f}%',f'{val["position"]:.1f}'])
    return table(["対象","クリック","直近表示","前期表示","CTR","平均順位"],rows)
def report_candidates(current,previous):
    hits=candidates(current,previous)
    if not hits:return "基準（表示60回以上・平均順位5〜20位・低CTRまたは表示増加）を満たす候補なし。\n"
    return table(["候補","表示","CTR","順位","理由"],[
       [" × ".join(keys).replace("|","/"),int(val["impressions"]),f'{val["ctr"]*100:.1f}%',f'{val["position"]:.1f}',why] for keys,val,old,why in hits])
def last_edited_page(url):
    """Read recent page source change from git; never invent edit dates."""
    try:
        parsed=urlparse(url)
        if parsed.netloc != HOST or parsed.scheme != "https":
            return None
        path=parsed.path
        if path == "/":
            files=["index.html","src/DecisionHub.tsx","src/App.tsx"]
        else:
            slug=path.strip("/")
            if not slug or not all(c.islower() or c.isdigit() or c == "-" for c in slug):
                return None
            files=[f"public/{slug}/index.html"]
        completed=process_run(["git","log","-1","--format=%cs","--",*files],
             cwd=Path(__file__).resolve().parents[1],capture_output=True,text=True,timeout=5,check=False)
        if completed.returncode:
            return None
        return date.fromisoformat(completed.stdout.strip()) if completed.stdout.strip() else None
    except (OSError,ValueError,TimeoutError,TimeoutExpired):
        return None

def page_ranking_trends(now,old,period_end,modified=None):
    """Small samples and edits after period_end must never look like SEO wins."""
    modified=modified or {}
    if not now:
        return "対象ページがありません。"
    rows=[]
    for key,cur in sorted(now.items(),key=lambda x:-x[1]["impressions"])[:8]:
        page=key[0].replace("|","/") if key else ""
        older=old.get(key,{})
        seen=int(cur["impressions"])
        previous=int(older.get("impressions",0))
        if seen>=10 and previous>=10:
            current_position=cur["position"]
            old_position=older["position"]
            difference=old_position-current_position
            ranking=f'{old_position:.1f} → {current_position:.1f}（{difference:+.1f}、正なら改善）'
        else:
            ranking=f'{cur["position"]:.1f}位（前後どちらか10表示未満・比較保留）'
        stamp=modified.get(key[0])
        if stamp is None:
            freshness="変更日を取得できず"
        else:
            days=(period_end-stamp).days
            if days<0:freshness="変更が集計期間後（効果未反映）"
            elif days<14:freshness="変更後14日未満"
            elif days<28:freshness="変更後14〜27日（28日比較待ち）"
            else:freshness="変更後28日以上（少数データに注意）"
        rows.append([page,seen,previous,ranking,stamp.isoformat() if stamp else "不明",freshness])
    return table(["ページ","今回表示","前期表示","平均順位の前期比較","HTML変更日","評価時期"],rows)

def api(url,body,token):
    request=HttpRequest(url,data=json.dumps(body).encode(),method="POST",headers={"Authorization":"Bearer "+token,"Content-Type":"application/json"})
    try:
        with urlopen(request,timeout=45) as r:return json.load(r)
    except HTTPError as e:
        # Never log response bodies, URLs, tokens, JSON credentials or private Google data.
        # Google returns a safe machine-readable failure reason, which narrows down
        # a missing API enablement versus property access without exposing secrets.
        import re
        service = "Search Console" if "/webmasters/v3/" in url else "GA4 Data API"
        reason = ""
        try:
            payload = json.loads(e.read().decode("utf-8"))
            problem = payload.get("error", {})
            errors = problem.get("errors") or []
            details = problem.get("details") or []
            candidates = ([problem.get("status")] +
                [item.get("reason") for item in errors if isinstance(item,dict)] +
                [item.get("reason") for item in details if isinstance(item,dict)])
            reason = next((value for value in candidates
                           if isinstance(value,str) and re.fullmatch(r"[A-Za-z][A-Za-z_]{1,63}",value)), "")
        except (ValueError, UnicodeDecodeError, OSError, TypeError, AttributeError):
            pass
        reason_text = f"（コード: {reason}）" if reason else ""
        if service == "Search Console":
            action = "Search Consoleの対象プロパティ、サービスアカウントの閲覧権限、Search Console APIの有効化を確認してください。"
        else:
            action = "GA4のプロパティ閲覧権限とGoogle Analytics Data APIの有効化を確認してください。"
        raise RuntimeError(f"{service} HTTP {e.code}{reason_text}。{action}") from None
    except URLError:
        service = "Search Console" if "/webmasters/v3/" in url else "GA4 Data API"
        raise RuntimeError(f"{service} に接続できませんでした。") from None
def gsc(token,site,period,dimensions):
    url="https://www.googleapis.com/webmasters/v3/sites/"+quote(site,safe="")+"/searchAnalytics/query"
    return api(url,{"startDate":period[0].isoformat(),"endDate":period[1].isoformat(),"dimensions":dimensions,"type":"web","dataState":"final","rowLimit":2000},token)
def ga4(token,property_id,period,dimensions):
    url=f"https://analyticsdata.googleapis.com/v1beta/properties/{property_id}:runReport"
    return api(url,{"dateRanges":[{"startDate":period[0].isoformat(),"endDate":period[1].isoformat()}],
        "dimensions":[{"name":x} for x in dimensions],"metrics":[{"name":"eventCount"}],"limit":"500",
        "dimensionFilter":{"filter":{"fieldName":"hostName","stringFilter":{"matchType":"EXACT","value":HOST}}}},token)
def ga4_realtime(token,property_id):
    """Optional GA4 last-30-minute diagnostic; property-wide, not host-filtered."""
    url=f"https://analyticsdata.googleapis.com/v1beta/properties/{property_id}:runRealtimeReport"
    return api(url,{"dimensions":[{"name":"eventName"}],
        "metrics":[{"name":"eventCount"}],
        "minuteRanges":[{"name":"last30min","startMinutesAgo":29,"endMinutesAgo":0}],
        "limit":"200"},token)

def ga_rows(resp):
    dims=[x["name"] for x in resp.get("dimensionHeaders") or []]
    data=[]
    for row in resp.get("rows") or []:
        d={k:v.get("value","") for k,v in zip(dims,row.get("dimensionValues") or [])}
        d["eventCount"]=int(number((row.get("metricValues") or [{}])[0].get("value")))
        data.append(d)
    return data
def authenticate():
    encoded=os.environ.get("GOOGLE_SERVICE_ACCOUNT_JSON","").strip()
    if not encoded:raise RuntimeError("GOOGLE_SERVICE_ACCOUNT_JSON がGitHub Secretsに未設定です。設定ガイドを確認してください。")
    try:
        from google.oauth2 import service_account
        from google.auth.transport.requests import Request
        creds=service_account.Credentials.from_service_account_info(json.loads(encoded),scopes=[
            "https://www.googleapis.com/auth/webmasters.readonly","https://www.googleapis.com/auth/analytics.readonly"])
        creds.refresh(Request())
        return str(creds.token)
    except Exception:
        raise RuntimeError("Google認証に失敗しました。JSON形式・API有効化・アカウント権限を確認してください。") from None
def render(cur,prev,whole,data,analytics=None,analytics_error=None,realtime=None,realtime_error=None,modified=None):
    output=["# くらし予報｜Google公式API 週次SEO点検",
      f"対象：{cur[0]} ～ {cur[1]}（直近3日を除く28日）",
      f"比較：{prev[0]} ～ {prev[1]}（前28日）",
      "検索タイプ：Google ウェブ検索。取得件数にはGoogle側の匿名化・行数制限があります。",
      "## サイト全体",overview(*whole)]
    if cur[0]<=date(2026,11,24):output.append("新しい専用計算ページの公開は2026-11-24。公開前データでは成果は判定できません。")
    for label,(now,older) in data.items():
        output.extend([f"## {label}｜上位（表示回数順）",report_top(now,older),
            f"### {label}｜検証候補（自動編集しない）",report_candidates(now,older)])
    if "ページ" in data:
        pages_now,pages_before=data["ページ"]
        output.extend(["## ページ別順位・更新後14日／28日の追跡",
            page_ranking_trends(pages_now,pages_before,cur[1],modified),
            "前期と今期の掲載順位は表示条件も異なるため、順位差だけでは改修の効果とは断定できません。28日間の前後比較も十分な表示数を確認してから判断します。"])
    output.append("少数表示や短期変動だけで本文・タイトルを変更しません。直近14日以内に編集したページは再編集を見送ります。")
    if analytics is None:
        if analytics_error:
            output.append("## GA4｜未取得（Search Consoleの集計は取得済み）\n"+analytics_error+"\nGA4のアクセス権限またはAPI設定が未完了のため、計算ツールのイベント数は集計していません。")
        else:
            output.append("## GA4\n未設定のため取得していません。数字のGA4_PROPERTY_IDをGitHub Variablesに追加してください。")
    else:
        now,older=analytics["events"]
        def counts(items):
            r=defaultdict(int)
            for item in ga_rows(items):
                if item.get("eventName") in EVENTS:r[item["eventName"]]+=item["eventCount"]
            return r
        nc,pc=counts(now),counts(older)
        output.extend(["## GA4｜計算ツールのイベント数（専用ホストに限定）",
          table(["イベント","直近28日","前28日"],[[event,nc[event],pc[event]] for event in EVENTS])])
        if nc["comparison_input_start"]:
            output.append(f"完了／入力開始（イベント数による参考比率）：{nc['comparison_calculation_complete']/nc['comparison_input_start']*100:.1f}% 。利用者単位の厳密な完了率ではありません。")
        by_page=defaultdict(lambda:defaultdict(int))
        for item in ga_rows(analytics["page"]):
            event=item.get("eventName","")
            if event in ("page_view","comparison_calculation_complete","comparison_article_click"):
                by_page[item.get("pagePath","")][event]+=item["eventCount"]
        paths=[("/", "トップページ"),
            ("/moving-value-calculator/","引っ越し比較"),
            ("/repair-or-replace-calculator/","家電比較"),
            ("/car-or-no-car-calculator/","車あり・なし比較"),
            ("/moving-expenses-guide/","引っ越し費用ガイド"),
            ("/appliance-replacement-guide/","家電の買い替え時期"),
            ("/car-annual-cost/","車の年間維持費")]
        output.extend(["### ページ別閲覧イベントと計算完了イベント",
          table(["ページ","閲覧イベント","完了イベント"],[
            [name,by_page[path]["page_view"],by_page[path]["comparison_calculation_complete"]]
            for path,name in paths]),
          "閲覧・完了はいずれもイベント数です。固有利用者数や検索流入数とは異なります。",
          "トップページのツール別内訳をGA4で見るには comparison_tool のカスタムディメンション登録が別途必要です。"])
        if nc["page_view"]<=5:
            output.append("注意：GA4のページ閲覧イベントが少数でも、GSCの検索結果表示回数は訪問回数ではありません。これだけで計測不備や利用者ゼロとは判断できません。タグ・実ブラウザでの検証と併せて見ます。")
        if not any(value["page_view"] for value in by_page.values()):
            output.append("注意：期間内にこのホストのpage_viewイベントが取得できませんでした。利用者ゼロと断定せず、GA4の測定ID・広告ブロッカー・計測タグの配信を確認してください。")
    if realtime is not None:
        realtime_counts={row["eventName"]:row["eventCount"] for row in ga_rows(realtime)
                         if "eventName" in row}
        output.extend(["## GA4｜直近30分のリアルタイム点検（GA4プロパティ全体）",
            "これは集計時点のイベント数です。サイトへのアクセスがなければ0件です。イベントの配信と正しいプロパティ設定の検証に利用してください。",
            table(["イベント","直近30分の件数"],[
                [event,realtime_counts.get(event,0)] for event in
                ("page_view","comparison_tool_view","comparison_input_start",
                 "comparison_calculation_complete","comparison_article_click","legacy_calculator_input_start")])])
    elif realtime_error:
        output.extend(["## GA4｜リアルタイム点検は未取得",realtime_error])
    output.extend(["## 判断","このワークフローは読み取り専用です。改善候補は人が確認し、必要最小限の編集・テスト・本番確認を経て反映してください。",
       "公開GitHubリポジトリではActionsレポートが第三者に閲覧される可能性があります。個人情報やAPI認証鍵は出力しません。"])
    return "\n\n".join(output)+"\n"
def main():
    step=os.environ.get("GITHUB_STEP_SUMMARY")
    try:
        cur,prev=windows()
        token=authenticate()
        site=os.environ.get("GSC_SITE_URL",SITE)
        whole=(totals(gsc(token,site,cur,[])),totals(gsc(token,site,prev,[])))
        data={}
        for name,dims in (("クエリ",["query"]),("ページ",["page"]),("クエリ×ページ",["query","page"])):
            data[name]=(indexed(gsc(token,site,cur,dims)),indexed(gsc(token,site,prev,dims)))
        analytics=None
        analytics_error=None
        prop=os.environ.get("GA4_PROPERTY_ID","").strip()
        if prop:
            if not prop.isdigit():
                analytics_error="GA4_PROPERTY_IDにはG-で始まる測定IDではなく数字のプロパティIDを指定してください。"
            else:
                try:
                    analytics={"events":(ga4(token,prop,cur,["eventName"]),ga4(token,prop,prev,["eventName"])),
                        "page":ga4(token,prop,cur,["eventName","pagePath"])}
                except RuntimeError as e:
                    analytics_error=str(e)
                    print("Search Consoleの取得は成功。GA4は未取得: "+analytics_error,file=sys.stderr)
        realtime=None
        realtime_error=None
        if prop and prop.isdigit() and analytics is not None:
            try:
                realtime=ga4_realtime(token,prop)
            except RuntimeError as e:
                realtime_error=str(e)
        inspected={}
        for key,val in sorted(data.get("ページ",({},{}))[0].items(),key=lambda x:-x[1]["impressions"])[:8]:
            if key:
                inspected[key[0]]=last_edited_page(key[0])
        report=render(cur,prev,whole,data,analytics,analytics_error,realtime,realtime_error,inspected)
        filename=Path(os.environ.get("REPORT_PATH","seo-report.md"))
        filename.write_text(report,encoding="utf-8")
        if step:
            with open(step,"a",encoding="utf-8") as f:f.write(report)
        print("週次SEO点検完了。レポートをGitHub Actionsに保存しました。")
        return 0
    except RuntimeError as e:
        message="## 週次SEO点検：データ取得不可\n\n"+str(e)+"\n\n今回は実データが得られず、サイトの変更も行っていません。\n"
        if step:
            with open(step,"a",encoding="utf-8") as f:f.write(message)
        print(str(e),file=sys.stderr)
        return 1
if __name__=="__main__":raise SystemExit(main())
