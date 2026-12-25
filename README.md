# 419 Saigon 3D: quán bar online

Web game 3D của quán 419. Ai mở link cũng vào được quán, đặt tên, chọn màu,
nhìn thấy những người khác đang đi lại và chat chung, không cần tài khoản.

## Bên trong gói này

- `server.js`: máy chủ. Phục vụ trang game, đồng bộ vị trí người chơi và tin nhắn (Socket.IO).
- `public/index.html`: toàn bộ game 3D (Three.js).
- `render.yaml`: cấu hình sẵn để đưa lên Render.com.

## Chạy thử trên máy tính

Cần cài Node.js 18 trở lên (tải ở nodejs.org).

```
npm install
npm start
```

Mở http://localhost:3000. Mở thêm một tab hoặc dùng điện thoại cùng mạng wifi
vào `http://<IP máy tính>:3000` để thấy hai người trong quán.

## Đưa lên mạng (Render.com, khoảng 15 phút)

1. Tạo tài khoản GitHub, tạo một repository mới, tải toàn bộ thư mục này lên
   (trừ thư mục `node_modules` nếu có).
2. Tạo tài khoản Render.com, chọn **New → Blueprint**, rồi chọn repository vừa tạo.
   Render tự đọc `render.yaml` để cài và chạy.
3. Sau vài phút, Render cấp một link dạng `https://419-saigon-3d.onrender.com`.
   Đó là link chơi.
4. Muốn dùng tên miền riêng, ví dụ `play.419saigon.com`: vào **Settings → Custom Domains**
   trên Render, rồi thêm bản ghi CNAME ở nơi anh mua tên miền.

Lưu ý: gói miễn phí của Render sẽ "ngủ" khi không có ai vào. Người đầu tiên
phải chờ khoảng một phút để server thức dậy. Muốn chạy liên tục thì chuyển sang
gói trả phí thấp nhất. Railway, Fly.io hoặc một VPS bất kỳ chạy Node.js đều dùng được.

## Chủ quán và nhân viên

- `OWNER_KEY` do Render tự sinh (xem ở Environment, bấm Copy value). Cách vào làm chủ quán: dán khóa vào ô
  "Nhân viên hoặc chủ quán 419?" ở màn hình vào quán, hoặc mở link:
  `https://bar419.onrender.com/#chu-quan=<OWNER_KEY>`. Mở link này một lần, thiết bị sẽ nhớ.
- Trong game, chủ quán bấm **Quản lý quán** để: giao hoặc thu vai trò (Bartender, Phục vụ, Bar back)
  cho người đang trong quán; tạo mã cho nhân viên; mở/đóng cửa; đổi Chill/Tiệc cho cả quán;
  gửi thông báo; tắt chat hoặc mời người gây rối ra ngoài.
- Mã nhân viên được ký bằng `OWNER_KEY`. Đổi `OWNER_KEY` thì mọi mã cũ mất hiệu lực.
- Thu hồi một mã vĩnh viễn: thêm phần sau dấu chấm của mã vào biến `STAFF_REVOKED`
  (nhiều mã cách nhau dấu phẩy). Thu hồi trong game có hiệu lực tới khi server khởi động lại.
- Chỉ nhân viên đi được vào lối sau quầy bar.

## Voice chat

- Bấm **Bật micro** để nói. Người đứng trong khoảng 5–6 m nghe được, xa thì nhỏ dần. Âm thanh có hướng trái/phải.
- Giọng nói đi thẳng giữa các máy (WebRTC), không qua server, không ghi âm.
- Chủ quán: nút **Nói cả quán** để cả quán cùng nghe; nút **Tắt mic** cạnh từng người trong bảng Quản lý quán.
- Một số mạng 4G không kết nối thẳng được. Khi cần, thêm máy chuyển tiếp TURN bằng biến
  `TURN_URL` (nhiều địa chỉ cách nhau dấu phẩy), `TURN_USER`, `TURN_PASS` trên Render.

## F&B: gọi món và vận hành quán

- Menu lấy từ `public/menu.json`, chép đúng từ menu in của quán (MENU_419_a5.pdf). Đổi menu ở quán thì sửa file này.
- Khách đến gần ghế có số (01–13 ở quầy, bàn 14–18) và bấm **Ngồi**. Mở **Menu**, bấm + để chọn món, **Gửi phiếu**. Phiếu tự ghi số bàn/ghế.
- **Bartender** vào sau quầy, nhận phiếu, pha bằng mini-game theo đúng nguyên liệu in trên menu.
- **Phục vụ** lấy món ở quầy, đi theo vòng sáng tới khách, bấm **Giao**.
- **Bar back** đi tới góc KHO sau quầy (gần cửa) để bổ sung đá, ly, rượu nền, nguyên liệu tươi.
- Món ăn do **bếp Lamie** tự làm. Khi vắng bartender, phục vụ hoặc bar back, quán tự vận hành (Bartender 419, Phục vụ 419, kho tự bổ sung).
- Khách nhận ly trong tay, bấm **Cụng ly**. Tab **Phiếu của tôi** có hóa đơn tham khảo theo giá thật.
- Gọi món trong game chỉ để chơi, không phải đơn đặt thật.

## Bàn DJ

- Chủ quán giao vai trò **DJ** (trong Quản lý quán, hoặc tạo mã DJ). DJ và chủ quán đứng ở góc DJ sẽ thấy nút **Mở bàn DJ**.
- Dán link YouTube để thêm bài (tối đa 30 bài chờ). Có phát/tạm dừng, bài tiếp, dừng hết, âm lượng chung.
- Cả quán nghe cùng bài, cùng đoạn; người vào sau cũng nghe đúng đoạn đang phát. Gần bàn DJ nghe to hơn.
- Mỗi khách có nút **Tắt nhạc** cho riêng máy mình. Trên điện thoại có thể phải chạm "Chạm để nghe nhạc" một lần.
- Bài nào YouTube chặn phát nhúng sẽ tự được bỏ qua.

## Thông số có thể chỉnh

- `MAX_PLAYERS` (biến môi trường): số người tối đa cùng lúc, mặc định 150.
- Tin nhắn tối đa 120 ký tự, mỗi người cách nhau ít nhất 0,8 giây để chống spam.
- Server giữ 40 tin nhắn gần nhất để người mới vào đọc được. Khi khởi động lại server, lịch sử chat sẽ mất.

## Phòng họp riêng của chủ quán

- Cửa ở cuối quán, ngay sau bàn 18 (biển PRIVATE · 419). Đèn cạnh cửa xanh là bạn được vào, đỏ là không.
- Chỉ chủ quán và khách được chủ quán mời mới vào được: Quản lý quán → danh sách người → **Mời vào phòng** / **Thu phòng họp**. Thu quyền khi khách đang ở trong thì khách được đưa ra ngoài cửa.
- Cách âm thật: máy chủ không chuyển tín hiệu giọng nói giữa trong và ngoài phòng, ai bước qua cửa thì kết nối giọng nói với phía bên kia bị cắt ngay. Chat trong phòng chỉ người trong phòng thấy (có dấu 🔒) và không lưu lại.
- Gọi món trong phòng: quản gia 419 mang vào, nhân viên phục vụ không vào phòng.

## Micro: khi kết nối trực tiếp không được

- Giọng nói đi thẳng giữa các máy (WebRTC). Nếu sau 5 giây hai máy không nối thẳng được (mạng 4G chặn, trình duyệt cũ), giọng nói tự đi qua máy chủ game ở chất lượng điện thoại, không cần dịch vụ TURN bên ngoài. Chỉ gửi khi đang nói, không ghi âm, không lưu.
- Trình duyệt trong Zalo/Facebook/Messenger thường chặn micro: game hướng dẫn khách mở bằng Safari hoặc Chrome.
- Lỗi xin quyền micro có hướng dẫn riêng cho từng trường hợp (bị chặn, không có micro, ứng dụng khác đang dùng).

## Phòng poker (Card Room)

- Cửa vòm "CARD ROOM" ở bức tường cuối quán, bên trái khu DJ. Ai cũng vào được.
- Bàn Texas Hold'em No-Limit 9 ghế: đến gần ghế bấm "Ngồi · Bàn poker" là vào bàn, từ 2 người là tự chia bài. Blind 50/100, mỗi người 10.000 chip ảo khi ngồi lần đầu, hết chip tự nạp lại. Chip ảo để chơi vui, không quy đổi thành tiền.
- Máy chủ chia bài (xáo bằng crypto), giữ bài riêng của từng người, tính side pot và so bài. Mỗi lượt 30 giây, hết giờ tự xem bài hoặc bỏ bài. Rời bàn giữa ván là bỏ bài.
- Chip mất khi máy chủ khởi động lại (như các dữ liệu khác trong bộ nhớ).

## Nhân vật

- Ở cổng vào (và trong quán: Chat → Đổi nhân vật) bấm "Chọn nhân vật": xem trước 3D xoay được, chọn Phong cách (Quý ông, Quý cô, Chàng trai, Cô gái, Dân chơi), Dáng người (Mảnh, Vừa, Vạm vỡ, Mũm mĩm, Nấm lùn), Tóc (6 kiểu) và màu tóc, Mũ (Fedora, Mũ chóp, Beret, Lưỡi trai, Mũ len), Phụ kiện (Kính, Kính râm, Ria mép, Nơ, Vòng cổ, Tai nghe), màu da, màu trang phục (12 màu). Có nút Ngẫu nhiên.
- Máy nhớ nhân vật cho lần sau. Nhân viên vẫn mặc đồng phục đen có huy hiệu khi vào ca, giữ nguyên dáng, tóc, mũ, phụ kiện.

## Poster sự kiện

- 5 poster dán trên tường gạch đối diện quầy bar, phía trên gương (từ cuối quán ra cửa: Thứ Tư 09.12, Thứ Năm 10.12, X-Mas Party 25.12 ở giữa, Lịch tháng 12, Thứ Bảy 12.12). Đứng gần bấm "Xem poster" để xem to, vuốt hoặc bấm mũi tên để chuyển.
- Đổi poster tuần mới: thay ảnh trong public/posters/ (mỗi poster 2 bản: tên.jpg bản to 1024×1280 và tên-sm.jpg bản 512×640 để dán lên tường) và sửa public/posters/posters.json (thứ tự từ cuối quán ra cửa, tối đa 5).

## Khu vườn và hút thuốc

- Lối ra ở tường phải của sảnh vào (biển "Khu vườn ›"), dẫn ra khu vườn ngoài trời: trời sao, dây đèn bóng tròn, hàng rào tre, cây xanh, sàn gỗ, đường đá. Chỗ ngồi: 4 ghế lounge quanh bếp lửa, 4 bàn tròn (10 ghế), ghế băng dài. Ghế G1–G14.
- Chỉ hút thuốc được ở khu vườn: bấm "Hút thuốc" (nhân vật cầm điếu thuốc, khói bốc lên, thỉnh thoảng rít và nhả khói, mọi người đều thấy), "Dập thuốc" để tắt. Đi vào trong quán thuốc tự dập; máy chủ cũng từ chối hút thuốc ngoài vườn.
- Ngoài vườn nhạc quán nhỏ và trầm hơn, có tiếng dế.

## Hồ bơi và sân khấu

- Từ khu vườn đi qua lối mở ở hàng rào phía đông. Hồ phát sáng có đèn dưới nước, thang, 8 ghế tắm nắng (W1–W8), 2 chòi cabana, hàng dừa, tường cây xanh.
- Đi xuống hồ là bơi: ngập tới ngực, đi chậm lại, có gợn sóng.
- Sân khấu: giàn khung, 2 cụm loa line array treo, 4 loa sub, bàn DJ 2 CDJ + mixer, màn LED 7 m, 6 đèn moving head, laser, đèn chớp, khói sân khấu. Tất cả theo một đồng hồ nhịp 124 BPM đồng bộ với máy chủ nên mọi người thấy cùng một màn.
- Khi không ai phát YouTube: tự chơi nhạc deep house đúng nhịp đèn (to nhất ở sân khấu, vọng nhỏ ra vườn). Khi DJ phát YouTube: nhạc vang to ở hồ; DJ đứng trước sân khấu cũng mở được bàn DJ.
- Chủ quán bật "Tiệc" trong Quản lý quán: laser, đèn chớp và màn LED chạy hết công suất. Không bật: đèn quét chậm, màu dịu.

## Cánh tây: Phòng game và Studio 419

- Cửa ở tường gạch bên trái, giữa bàn 17 và 18 (biển "Game · Studio 419").
- Phòng game: 2 bảng phi tiêu (đứng sau vạch vàng, bấm "Chơi phi tiêu": tâm ngắm trôi, bấm Ném, 3 phi tiêu/lượt, tính điểm chuẩn, tối đa 180), bảng vàng điểm cao trong ngày trên tường (máy chủ giữ, mất khi máy chủ khởi động lại), bàn bi-a, 2 máy arcade, bàn đứng 3 ghế cao (V1–V3).
- Studio 419: phông nhung đỏ, neon "For One Night", logo, 2 softbox, đèn vòng, vòng tròn vàng "Đứng đây". Bấm "Chụp ảnh 419": đếm 3-2-1, flash, ra ảnh 1080×1350 (khổ Instagram) có khung 419, tên, ngày, địa chỉ; Lưu ảnh hoặc Chia sẻ thẳng.

## Dễ dùng và tối ưu

- Nút "Đi tới" trên cùng: chuyển nhanh tới Cửa vào, Quầy bar, Khu DJ, Phòng poker, Phòng game, Studio 419, Khu vườn, Hồ bơi, Phòng họp (nếu được mời); bật/tắt sơ đồ nhỏ. Sơ đồ nhỏ mặc định tắt trên điện thoại.
- Đèn: mọi đèn trong game là dữ liệu, mỗi lúc chỉ 8 đèn gần người chơi nhất được bật (thay vì 17+), nên máy yếu chạy nhẹ hơn và không giật khi đi giữa các phòng.
- Máy chủ nén gzip: trang và thư viện 3D tải nhỏ hơn khoảng 70%.
- `packed.js`: trang, three.js và socket.io được nén sẵn một lần lúc khởi động rồi gửi từ bộ nhớ. Sửa `public/index.html` thì khởi động lại server mới thấy.
- Chỉ vẽ khu đang đứng và khu nhìn thấy qua cửa (`zoneTick` trong index.html); vật đứng yên được gộp lại, mỗi nhân vật là một lần vẽ. Vật mới có chuyển động thì thêm vào danh sách `moves`, nếu không sẽ bị đứng yên.
- Vị trí gửi 10 lần mỗi giây, 8 byte mỗi người.
- Vòng quay nhận khách theo mã máy: rớt mạng vào lại vẫn giữ lượt và mã trúng (mất nếu server khởi động lại).

## Đồ họa quầy bar (bản thử, 08/12/2026)

- Mặt quầy gỗ sơn bóng có gân và mép bo tròn; mặt trước ốp gân gỗ (vẽ sẵn lên bề mặt, không tốn hình khối); nẹp đồng xước ở chân quầy, thanh gác chân đồng có giá đỡ.
- 13 ghế quầy mới: đệm và lưng da bọc nút kiểu chesterfield, khung sắt thanh mảnh, vòng gác chân và chân bọc đồng.
- Đèn bàn xanh ngọc đậm hơn, có quầng sáng và vũng sáng in trên mặt quầy; bóng tối mềm dưới quầy, dưới ghế, dưới bàn và chân tường; phản chiếu ấm của căn phòng trên đồng, gỗ bóng, da và chai.
- Gộp các vật đứng yên theo vật liệu và theo từng ô 4 m: số lượt vẽ quanh quầy giảm khoảng 25%. Chai trên kệ dùng hình gọn hơn (bằng một phần ba số tam giác).
- Mức đồ họa (nút Đi tới): Tự động, Thấp (bỏ phản chiếu, độ nổi bề mặt và quầng sáng), Vừa, Cao (thêm ánh đèn chính có bóng đổ thật ở khu quầy bar, hình sắc nét hơn). Tự động: bắt đầu ở Vừa; dưới 45 khung hình mỗi giây thì vẽ ít điểm ảnh hơn (không khựng), vẫn dưới 35 mới chuyển sang Thấp; máy nhớ mức đã chọn cho lần sau. Cao chỉ bật khi người chơi tự chọn. Các khu chưa nhìn thấy được nạp dần từ lúc còn ở màn hình nhập tên.

## Giáng sinh (tự bật 1/12 – 6/1, xem thử ngoài mùa bằng ?xmas)

- Cây thông trang trí trong góc trước bên trái quầy (cạnh biển Tito's) và một cây cao trong vườn: bóng đỏ, vàng, bạc, chuỗi đèn nhấp nháy ấm, ngôi sao xoay, hộp quà dưới gốc.
- Dây lá thông có đèn chạy dọc nóc kệ rượu và tường trước, vòng hoa nơ đỏ trên cửa ra vào, quả châu lớn treo trên quầy.
- Tuyết rơi khi ở ngoài trời (vườn, hồ bơi). Bartender và Dealer đội mũ Noel; khách chọn được "Mũ Noel" trong Đổi nhân vật.

## Vòng quay may mắn có nhà tài trợ (Quản lý quán → Vòng quay may mắn)

- Chủ quán chọn nhà tài trợ (Tito's, East West hoặc tên khác), ghi giải thưởng, chọn giờ quay (giờ Việt Nam). Giờ đã qua trong hôm nay được hiểu là ngày mai; dòng chữ dưới ô giờ nói rõ hôm nay hay ngày mai và còn bao lâu.
- "Chạy demo · chỉ mình tôi thấy": quay sau 1 phút, chỉ máy chủ quán hiện bảng đếm ngược và vòng quay; mọi người đang online được đưa vào vòng để xem thử, không ai được báo trúng.
- "Thêm vào hàng chờ": mỗi giải là một lượt, có giờ quay riêng (tối đa 30 lượt). Một giải quay nhiều lần thì đặt số lượt và khoảng cách phút. Mỗi lượt chọn được 1–20 người trúng: vòng quay chạy lần lượt cho từng người, mỗi người một mã riêng, không ai trúng hai lần trong cùng lượt. Lượt gần nhất đếm ngược cho cả quán; quay xong giữ kết quả 25 giây rồi lượt kế tự lên. Lượt đã tới giờ trong lúc chờ được đếm ngược thêm 30 giây.
- Khách bấm "Tôi đủ 18 tuổi · Tham gia" một lần là có mặt trong mọi lượt còn lại của đêm, miễn còn online lúc quay. Bật "Ai trúng rồi thì nhường khách khác" thì mỗi máy trúng tối đa một giải trong đêm. Danh sách tham gia và người trúng làm mới khi hàng chờ trống và đã 6 giờ không có lượt nào. Máy chủ chọn ngẫu nhiên (crypto), người trúng nhận mã riêng, mang mã cùng CCCD tới 419 để nhận. "Quay ngay lượt kế", "Bỏ" từng lượt, "Tải biên bản quay" (danh sách người tham gia, giờ quay, người trúng, mã).
- **Bartender** cũng tạo được vòng quay: bấm nút **Vòng quay** trên thanh điều khiển (chạy demo, thêm lượt, quay ngay, bỏ lượt). Bartender không bỏ hay quay sớm được lượt chủ quán đã đặt; chỉ chủ quán tải được biên bản vì trong đó có mã trúng. Khi đang có vòng quay thật thì không chạy demo được.
- Lưu ý pháp lý: Luật Phòng, chống tác hại của rượu, bia 2019 cấm dùng rượu từ 15 độ trở lên để khuyến mại; quay thưởng cần đăng ký với Sở Công Thương. Bảng quản lý cảnh báo khi giải là rượu mạnh.

## Karaoke 419 (phòng cách âm, phía nam cánh tây)

- Vào từ phòng game: cửa bọc nệm ở tường nam (biển "KARAOKE · phòng cách âm"), hoặc "Đi tới" → Karaoke. Phòng 9,2 × 9 m.
- Màn hình 5,2 × 2,9 m trên tường tây, sân khấu thấp có 2 chân micro, loa hai bên; ghế sofa nhung chữ U 12 chỗ (R1–R12), bàn thấp; tường mút tiêu âm, đèn neon, quả cầu disco, đèn màu chạy.
- Chọn bài: bấm "Chọn bài hát", gõ tên (máy chủ tìm trên YouTube kèm chữ karaoke) hoặc dán link YouTube; mỗi người tối đa 2 bài trong hàng chờ. Người hát, chủ quán và nhân viên bỏ qua được bài.
- Bài đang hát phát đồng bộ cho mọi người trong phòng, hiện lớn trên màn hình điện thoại hoặc máy tính (thu nhỏ được) để đọc lời; màn hình trong phòng ghi đang hát gì, ai hát, bài tiếp theo.
- Cách âm: giọng nói và nhạc karaoke không ra ngoài; nhạc của quán gần như tắt khi ở trong phòng; trong phòng ai cũng nghe rõ người hát.

## Chuyển động và nhân vật (08/12/2026)

- Di chuyển có quán tính: tăng tốc và hãm dần, người tự xoay theo hướng đi với tốc độ xoay giới hạn, đâm vào tường thì mất đà thay vì trượt mài.
- Đi bộ và chạy bộ (Shift; trên điện thoại đẩy cần điều khiển ra sát mép): dáng đi tính theo tốc độ thật, chân sải và gập gối khi nhấc, tay đánh chéo với chân, người nhấp nhô theo bước, nghiêng về trước khi chạy, nghiêng vào vòng cua; đứng yên thì thở nhẹ, mắt chớp.
- Nhân vật có vai, khuỷu tay, bàn tay, mũi giày tròn; tay phải nâng ly/khay khi cầm đồ; bóng mềm dưới chân mọi người.
- Người chơi khác được nội suy theo các mốc vị trí (trễ 120 ms, tốc độ đều, không giật), máy chủ gửi vị trí 15 lần/giây.
- Camera bám mượt không phụ thuộc tốc độ khung hình, nhìn hơi về phía trước hướng đi, lùi ra và mở góc nhẹ khi chạy.
- Sàn gỗ bóng theo từng tấm ván, viền tối và hạt phim nhẹ cho khung hình điện ảnh.

## TV 419 (tường sau bàn DJ)

- TV 2,6 m treo trên tường sau bàn DJ, quay về quầy bar. Chủ quán và nhân viên bấm "Đổi kênh" ở thẻ 📺 góc phải (khi ở trong quán) và dán link YouTube, video thường hoặc phát trực tiếp; "Tắt TV" để tắt.
- Cả quán xem cùng một giây; hình YouTube được đặt đúng phối cảnh lên mặt TV trong không gian 3D. Video thường tự lặp lại khi hết.
- Tiếng TV mặc định tắt; mỗi khách tự "Bật tiếng", nghe to hơn khi ngồi gần.
- Chiếu ảnh quán thật: trong "Đổi kênh" bấm "Chiếu ảnh quán lên TV", chọn tối đa 20 ảnh từ điện thoại. Ảnh tự thu về 1600 px, TV chiếu lần lượt 8 giây/ảnh, zoom chậm và chuyển mềm, mọi người thấy cùng một ảnh. "Xóa ảnh" để gỡ. Ảnh giữ trên máy chủ đến khi máy chủ khởi động lại. Chỉ chủ quán và nhân viên tải được (vé tải dùng một lần, hạn 2 phút).

## Hẻm 158 (lối vào)

- Ngoài hẻm là mặt tiền 419 (158/6) dựng theo ảnh thật; cửa vòm tự mở khi đến gần.
- Các nhà xung quanh đều treo biển CHO THUÊ và biển số xanh: phía 419 có 158/8 (sát vách); phía đối diện 158/9, 158/7, 158/5. Đến gần bấm "Thuê nhà ..." để xem thẻ giới thiệu cho thương hiệu.
- Trước 158/9 là quán cà phê vỉa hè đang cho thuê: xe cà phê, 3 bàn thấp, 9 ghế nhựa ngồi được (C1–C9), bảng phấn "Đang cho thuê", dây bóng đèn.

## Phòng ngủ riêng (sau kệ sách bí mật)
- Trong phòng họp riêng, kệ sách ở góc trái tường sau là cửa bí mật: chủ quán và khách được mời đến gần thì kệ tự xoay mở.
- Phòng ngủ: tường gấm đỏ trên ốp gỗ óc chó, trần ô cờ kem viền vàng, giường bốn cột đồng với màn voan, đầu giường nhung xanh ngọc, cánh hồng, đèn chùm pha lê, cửa sổ nhìn thành phố đêm, ghế dài, bàn trang điểm, xô champagne.
- 5 chỗ ngồi S1–S5. Cách âm giống phòng họp. Mục "Đi tới → Phòng ngủ" chỉ hiện với người có quyền.

## Hẻm 158 ra đường Nguyễn Công Trứ
- Từ ngoài nhìn vào 419, đi về bên trái: hẻm hẹp giữa hai dãy nhà ống (158/10–158/19, đều treo bảng cho thuê), dây điện chằng chịt, phơi đồ, chậu cây, bàn thờ ông địa, xe máy dựng sát tường, đèn tuýp và lồng đèn.
- Đầu hẻm có cổng "Khu phố văn hóa · Hẻm 158", bảng tên đường xanh "Nguyễn Công Trứ · Quận 1".
- Đường Nguyễn Công Trứ: vỉa hè lát gạch, cây cổ thụ, đèn đường, mặt tiền hàng quán sáng đèn, xe máy và taxi chạy một chiều, ngã tư có vạch kẻ và đèn giao thông.
- Cột chỉ đường: Bam Bam (41–43 Nam Kỳ Khởi Nghĩa) và Zion Sky Lounge (87A Hàm Nghi), đứng gần bấm "Chỉ đường tới club" để mở Google Maps. Cuối đường thấy tòa nhà có ánh đèn sân thượng.
- Toàn bộ khu đường chỉ vẽ khi người chơi đang ở ngoài phố, nên không làm nặng phần trong quán.

## Phòng họp mở rộng
- Phòng họp riêng nới rộng về phía tây: từ 6 m lên 12 m × 6 m.
- Bàn họp gỗ óc chó dài 6,6 m, 16 ghế da (7 mỗi bên + 2 đầu bàn), cộng 2 ghế bành trước lò sưởi: tổng 18 chỗ (P1–P18).
- Màn hình trình chiếu trên tường tây, kệ gỗ bên dưới; hai đèn chùm đồng dọc bàn.
- Đồ trong phòng được gộp mesh để không nặng thêm.

## Mã cửa phòng họp
- Khách đứng trước cửa phòng họp bấm "Nhập mã phòng họp", gõ mã đúng là cửa mở. Mã được kiểm tra trên server, không nằm trong code trình duyệt.
- Mã mặc định 419419. Đổi mã: đặt biến môi trường ROOM_CODE trên Render (Environment), không cần sửa code.
- Sai 5 lần trong 1 phút thì phải chờ.
- Phòng ngủ sau kệ sách vẫn chỉ dành cho chủ quán và khách được chủ quán mời (mời từ bảng Quản lý). Mã cửa không mở phòng ngủ.

## Chowchow (158/9 + cà phê vỉa hè)
- Nhà 158/9 và cà phê vỉa hè đã cho Chowchow thuê (phin · matcha · tea, TikTok @chowchowmatcha). Gỡ khỏi danh sách nhà cho thuê.
- Mặt tiền: tầng trệt mở, cửa xếp kéo sang hai bên, mái hiên sọc xanh ngọc và băng rôn "CHOWCHOW MATCHA Ở ĐÂY NHA KHÁCH IU DẤU ƠIII", tầng trên có dải bông gió đỏ gạch.
- Xe bán nước inox phía trước với hộp đèn logo (public/chowchow-logo.png, cắt từ file logo hộp đèn) kèm TikTok, menu đèn, standee hồng "Mua 1 tặng 1".
- Bên trong: tường xanh bạc hà, quầy inox, tủ lạnh, kệ sữa yến mạch và hũ matcha, menu đèn, logo trên tường; 2 bàn 4 ghế nhựa (C10–C13). Bàn ghế vỉa hè C1–C9 đổi sang màu Chowchow.
- Menu: Matcha latte, Hojicha latte, Cacao latte, mỗi ly 100k, tặng bánh quy miễn phí. Sửa ở một chỗ: MENU_CC trong public/index.html.

## 419 Poker Tour (tour.js)
- Phòng poker là phòng chờ: poster luật giải (tường trái) và bảng điện tử (tường sau). Đứng trong phòng bấm "Đăng ký tour".
- Mở đăng ký lúc 10:00 và 20:00 (giờ VN). Đủ 30 người là đếm ngược 2 phút rồi bắt đầu; sau 2 tiếng chưa đủ thì hủy lượt. Chủ quán có nút "Mở tour ngay" / "Hủy lượt tour".
- Cửa ở tường phải phòng poker dẫn vào Tour Hall: 5 bàn vòng loại 6 người (ghế U11–U56) và Final Table trên bục (U61–U66), bảng lớn hiện level, đồng hồ, chip dẫn đầu.
- Cấu trúc: 10.000 chip, level 10 phút, ante big blind từ level 4, nghỉ 5 phút sau level 6. Blind: 50/100, 75/150, 100/200, 150/300, 200/400, 300/600, nghỉ, 400/800, 600/1.200, 800/1.600, 1.000/2.000, 1.500/3.000, 2.000/4.000, 3.000/6.000…
- Luật: 20 giây mỗi lượt + 60 giây dự phòng cả giải; vắng mặt vẫn bị trừ blind/ante và tự bỏ bài; gộp bàn khi còn 24/18/12, cân bàn giữa các ván; còn 6 người vào Final Table; cùng bị loại một ván thì ai nhiều chip đầu ván xếp trên.
- Vô địch nhận mã 6 ký tự để đổi giải tại 419 (server log ghi lại mã). Đổi nội dung giải: biến môi trường TOUR_PRIZE trên Render.
- Người chơi được nhận diện bằng mã lưu trong trình duyệt, tải lại trang vẫn giữ chỗ. Dữ liệu giải nằm trong bộ nhớ server: Render khởi động lại giữa giải thì giải mất.
- Kiểm thử: TOUR_CLOCK=60 chạy đồng hồ nhanh 60 lần; bot mô phỏng 30 người (xem /tmp/sio/bots.js khi phát triển).

## Danh sách người trong quán và nhắn riêng
- Bấm "N người trong quán" ở góc trên để mở danh sách (nhân viên có nhãn vai trò); bấm "Thu gọn" hoặc bấm lại để ẩn. Máy nhớ trạng thái mở/đóng.
- Nút "Nhắn" cạnh tên: ô chat chuyển sang nhắn riêng (hiện "→ Tên", bấm × để quay lại chat chung). Tin nhắn riêng nằm chung khung chat nhưng màu tím; bấm vào tin để trả lời. Chỉ người gửi và người nhận thấy, server không lưu.

## Tiệm hoa Hẻm Hoa (158/7, cạnh Chowchow)
- Kiểu container boutique theo ảnh Dino gửi: mặt tiền thép gân xanh navy, biển chữ vàng "Hẻm Hoa · Floristry & Gifts", dải gỗ sồi, khung kính đen với cửa kính mở toang, sàn gỗ trước cửa, giỏ hoa treo trên tay sắt, hồng leo trụ phải, thùng gỗ chậu hoa và bó hoa giấy kraft, bảng phấn.
- Bên trong: hai kệ năm tầng giống hệt nhau ở hai bên tường, cao quá nửa tường, tầng nào cũng xô hoa; dãy xô dưới sàn trước mỗi kệ; quầy đá cẩm thạch dời ra giữa tường sau dưới kệ bình (mọi bình đều cắm hoa), hai đèn chụp đồng; mây hoa treo kín trần; khung cửa kết hoa, 4 giỏ hoa treo, bồn hoa cửa sổ tầng trên. Ghế băng đã bỏ để lấy chỗ cho kệ.
- Đã gỡ 158/7 khỏi danh sách cho thuê; đèn đường dời sang ranh 158/7–158/5; standee Chowchow dời sát cửa Chowchow.
- Vỉa hè trước Hẻm Hoa: chậu đất nung cắm hoa hai bên lối vào (kệ bậc bên phải cửa nhìn từ hẻm, cụm chậu trước thùng gỗ lan sang 158/5); bảng phấn dời qua bên trái (nhìn từ hẻm, phía 158/5). Bỏ hai bàn cà phê trước tiệm hoa; Chowchow còn một bàn (C1–C3) trước xe bán nước.
- Bảng phấn Chowchow (menu 100k) dời từ giữa hẻm vào sát mép trái mặt tiền Chowchow (phía tiệm hoa); standee hồng "Tặng bánh quy" đứng ngay trong cửa Chowchow.

## Điểm xuất phát
- Người chơi vào game đứng ngay trong cửa quán, nhìn vào quầy bar (Dino đổi lại 09/12/2026). Ra hẻm bằng cửa chính hoặc "Đi tới → Ngoài hẻm".

## ECO Pet Hotel & Clinic (158/17 + 158/19)
- Hai nhà 158/17 và 158/19 gần đầu hẻm (phía đường Nguyễn Công Trứ) gộp thành mặt tiền ECO: tường trắng, nan gỗ, mái hiên navy với hộp đèn logo ECO (public/eco-logo.png, lấy từ repo eco-virtual-clinic), biển dọc nhô ra hẻm đọc được từ đầu hẻm, mặt kính in dấu chân, cửa kéo mở.
- Vào được sảnh: tường logo và quầy lễ tân, cửa "Phòng khám" và "Spa & Grooming", ghế chờ (C16–C18), kệ đồ thú cưng, hai chú chó và một chú mèo.
- Nút "Vào ECO Pet Hotel" (trước cửa hoặc ở quầy) mở thẻ ECO, bấm "Vào ECO" đi tới /eco. Server chuyển /eco tới biến môi trường ECO_URL (đặt trên Render khi ECO có link chạy thật, phải là https); chưa đặt thì hiện trang "ECO sắp mở".
- ECO là thế giới 3D riêng của họ (server, đăng nhập, dữ liệu riêng); game 419 chỉ dẫn khách sang, không trao đổi dữ liệu.

## Xe Bánh Tráng Bé Gin (đầu hẻm 158)
- Xe bánh tráng gỗ có hộp đèn logo Bé Gin, 2 bảng menu, đèn lồng mây — đặt ở đầu hẻm 158, phía bắc, đối diện ECO Pet Hotel.
- 2 bộ bàn nhựa xanh + 6 ghế đỏ (ghế C19–C24, ngồi được như bàn cà phê vỉa hè).
- Xe gỗ nâu sô-cô-la đậm, treo 4 dây bịch bánh tráng trên khung; kéo ra cách cửa cuốn ~0,8 m để có chỗ đứng bán.
- Menu thật (Trộn không topping / Trộn cơ bản) trên xe và dán ở cửa cuốn phía sau, kèm mã QR Zalo đặt hàng (public/begin-menu.jpg, begin-qr.jpg).

## Phòng Tiến Lên (cạnh Tour Hall)
- Vào qua cửa ở tường đông của Tour Hall (biển "TIẾN LÊN →"), hoặc menu Đi tới → Phòng Tiến Lên.
- 4 bàn × 4 ghế (L11–L44). Đủ 2–4 người ngồi là tự chia bài; mỗi lượt 25 giây.
- Luật Tiến Lên miền Nam (tienlen.js): lẻ, đôi, sám, tứ quý, sảnh, đôi thông; chặt heo/đôi heo bằng 3–4 đôi thông, tứ quý; bỏ lượt mất quyền tới hết vòng; ván đầu lá nhỏ nhất đi trước, ván sau người nhất đi trước; tới trắng (tứ quý heo, sảnh rồng, 6 đôi, 5 đôi thông); cóng −2.
- Điểm theo phiên: nhất +3, nhì +1, ba −1, bét −3. Chơi vui, không có giá trị quy đổi.

## Lưu về màn hình điện thoại (PWA)
- public/manifest.webmanifest + public/sw.js: cài được như app (icon 419, mở toàn màn hình). Trang luôn lấy bản mới; ảnh, three.js lấy từ cache.
- Khoảng 90 giây sau khi vào quán (không đang ngồi bàn bài) hiện thẻ gợi ý: Android Chrome có nút cài thật; iPhone hướng dẫn Chia sẻ → Thêm vào MH chính; trong Zalo/Facebook nhắc mở bằng Chrome/Safari. "Để sau" = 7 ngày. Thêm `?a2hs=now` để xem thẻ ngay.

## Đầu hẻm & Bảng Hẹn
- Khách vào game đứng thẳng trong quán, ở lối đi giữa bàn và quầy bar, mỗi người một chỗ (Dino đổi 25/12/2026). Bảng Hẹn ở ngoài hẻm, trước cửa.
- Mỗi lời hẹn có con dấu tròn ghi số người đã nhận (đỏ; xanh khi đang diễn ra) và tên người tham gia.
- Bảng Hẹn lớn (3 × 1,9 m) treo trên bức tường cuối lối đi, cạnh chậu cây bên phải cửa 419 (hen.js): để lại giờ (7 ngày tới), chỗ hẹn, lời nhắn; người khác bấm "Tôi vào". Mặt bảng hiện 6 hẹn gần nhất; màn hình đăng nhập hiện giờ vàng (21:00–23:00) và hẹn sắp tới.
- 10 phút trước giờ hẹn nhắc người đã nhận; tới giờ, ai đang online đều thấy thanh "Đang có hẹn ở … · Đến ngay". Hẹn tự gỡ sau 2 tiếng. Mỗi người tối đa 3 hẹn; người hẹn hoặc chủ quán gỡ được.
- Lưu ở DATA_DIR/hen.json (mặc định ./data). Gói Render miễn phí xóa file khi khởi động lại: gắn ổ đĩa (Render Disk) và đặt DATA_DIR để giữ lâu dài.
