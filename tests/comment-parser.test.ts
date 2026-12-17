import { describe, expect, it } from 'vitest';
import { getBangumiSmileUrl, renderBbcode } from '../src/shared/bbcode';
import { normalizeP1Comments, parseBgmHtmlComments } from '../src/shared/comment-parser';

describe('bbcode & comment-parser', () => {
  it('renders BBCode safely and blocks XSS payloads', () => {
    const input =
      '[b]神回[/b]\n[mask]剧透内容[/mask]\n[url=javascript:alert(1)]bad[/url]\n[url=https://bgm.tv/ep/1]ok[/url]\n<script>alert(1)</script>';
    const html = renderBbcode(input);

    expect(html).toContain('<strong>神回</strong>');
    expect(html).toContain('class="bgm-mask"');
    expect(html).toContain('href="https://bgm.tv/ep/1"');
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('maps Bangumi emoticons and renders [img]/[photo] safely', () => {
    expect(getBangumiSmileUrl(1)).toEqual({
      url: 'https://bgm.tv/img/smiles/bgm/01.png',
      isSticker: false
    });
    expect(getBangumiSmileUrl(11)).toEqual({
      url: 'https://bgm.tv/img/smiles/bgm/11.gif',
      isSticker: false
    });
    expect(getBangumiSmileUrl(38)).toEqual({
      url: 'https://bgm.tv/img/smiles/tv/15.gif',
      isSticker: false
    });
    expect(getBangumiSmileUrl(200)).toEqual({
      url: 'https://bgm.tv/img/smiles/tv_vs/bgm_200.png',
      isSticker: true
    });
    expect(getBangumiSmileUrl(500)).toEqual({
      url: 'https://bgm.tv/img/smiles/tv_500/bgm_500.gif',
      isSticker: true
    });

    const input = [
      '(bgm01) (bgm11) (bgm38) (bgm200) (bgm500) (musume_01) (blake_05)',
      '[img]https://example.com/shot.jpg[/img]',
      '[img=320,180]https://lain.bgm.tv/pic/photo/l/aa/bb/123.jpg[/img]',
      '[photo]aa/bb/456.jpg[/photo]',
      '[img]javascript:alert(1)[/img]',
      '[url=https://example.com/(bgm38)]link[/url]'
    ].join('\n');

    const html = renderBbcode(input);
    expect(html).toContain('src="https://bgm.tv/img/smiles/bgm/01.png"');
    expect(html).toContain('src="https://bgm.tv/img/smiles/bgm/11.gif"');
    expect(html).toContain('src="https://bgm.tv/img/smiles/tv/15.gif"');
    expect(html).toContain('src="https://bgm.tv/img/smiles/tv_vs/bgm_200.png"');
    expect(html).toContain('src="https://bgm.tv/img/smiles/tv_500/bgm_500.gif"');
    expect(html).toContain('src="https://bgm.tv/img/smiles/musume/musume_01.gif"');
    expect(html).toContain('src="https://bgm.tv/img/smiles/blake/blake_05.gif"');
    expect(html).toContain('class="bgm-emoji bgm-sticker"');
    expect(html).toContain('referrerpolicy="no-referrer"');
    expect(html).toContain('class="bgm-comment-img" src="https://example.com/shot.jpg"');
    expect(html).toContain('data-lightbox-src="https://example.com/shot.jpg"');
    expect(html).toContain('src="https://lain.bgm.tv/pic/photo/l/aa/bb/123.jpg"');
    expect(html).toContain('src="https://lain.bgm.tv/pic/photo/l/aa/bb/456.jpg"');
    expect(html).not.toContain('javascript:');
    expect(html).toContain('href="https://example.com/(bgm38)"');
  });

  it('normalizes next.bgm.tv p1 comments with nested replies and deleted items', () => {
    const raw = {
      data: [
        {
          id: 9001,
          content: '太精彩了[mask]结局反转[/mask]',
          createdAt: 1700000000,
          user: {
            username: 'alice',
            nickname: '爱丽丝',
            avatar: { medium: '//lain.bgm.tv/pic/user/m/000/01.jpg' }
          },
          replies: [
            {
              id: 9002,
              content: '同意',
              createdAt: 1700000100,
              user: { username: 'bob', nickname: '鲍勃' }
            }
          ]
        },
        {
          id: 9003,
          state: 5,
          content: 'deleted content',
          user: { username: 'charlie', nickname: '查理' }
        }
      ]
    };

    const parsed = normalizeP1Comments(raw);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].user.avatar).toBe('https://lain.bgm.tv/pic/user/m/000/01.jpg');
    expect(parsed[0].replies).toHaveLength(1);
    expect(parsed[0].replies[0].floor).toBe('1-1');
    expect(parsed[1].isDeleted).toBe(true);
    expect(parsed[1].content).toBe('该评论已被删除或折叠');
  });

  it('parses bgm.tv HTML episode comments and strips unsafe scripts/attributes', () => {
    const html = `
      <div id="comment_list">
        <div id="post_555" class="row_reply" data-item-user="u1">
          <a href="/user/u1" class="avatar"><span style="background-image:url('//lain.bgm.tv/avatar/u1.jpg')"></span></a>
          <div class="inner">
            <span class="re_info"><small>#1 - 2024-02-01 22:30</small></span>
            <strong><a href="/user/u1" class="l">用户A</a></strong>
            <div class="reply_content">
              <div class="message clearit">
                作画爆炸<span class="text_mask">真凶是XX</span>
                <script>evil()</script>
                <a href="https://img.example.com/full.png"><img src="https://img.example.com/pic.png" onerror="alert(1)" alt="shot"></a>
                <img src="javascript:alert(1)" alt="bad">
                <img src="https://lain.bgm.tv/img/smiles/tv/01.gif" alt="smile">
                <img src="https://bgm.tv/img/smiles/musume/musume_01.gif" alt="musume">
              </div>
            </div>
            <div class="topic_sub_reply">
              <div id="post_556" class="sub_reply_bg">
                <a href="/user/u2" class="avatar"></a>
                <div class="inner">
                  <span class="re_info">#1-1 - 2024-02-01 22:35</span>
                  <strong><a href="/user/u2" class="l">用户B</a></strong>
                  <div class="cmt_sub_content">确实</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    const parsed = parseBgmHtmlComments(html);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].id).toBe('555');
    expect(parsed[0].floor).toBe('1');
    expect(parsed[0].user.nickname).toBe('用户A');
    expect(parsed[0].user.avatar).toBe('https://lain.bgm.tv/avatar/u1.jpg');
    expect(parsed[0].content).toContain('class="bgm-mask"');
    expect(parsed[0].content).toContain('class="bgm-emoji" src="https://lain.bgm.tv/img/smiles/tv/01.gif"');
    expect(parsed[0].content).toContain('class="bgm-emoji bgm-sticker" src="https://bgm.tv/img/smiles/musume/musume_01.gif"');
    expect(parsed[0].content).toContain('class="bgm-comment-img" src="https://img.example.com/pic.png"');
    expect(parsed[0].content).toContain('referrerpolicy="no-referrer"');
    expect(parsed[0].content).not.toContain('onerror');
    expect(parsed[0].content).not.toContain('javascript:');
    expect(parsed[0].content).not.toContain('<script>');
    expect(parsed[0].content).not.toContain('href="https://img.example.com/full.png"');
    expect(parsed[0].replies).toHaveLength(1);
    expect(parsed[0].replies[0].user.nickname).toBe('用户B');
    expect(parsed[0].replies[0].content).toBe('确实');
  });
});
