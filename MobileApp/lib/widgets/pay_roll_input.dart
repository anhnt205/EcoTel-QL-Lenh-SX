import 'dart:async';
import 'package:flutter/material.dart';
import 'package:soft/models/user_model.dart';
import 'package:soft/services/user_service.dart';

class PayRollInput extends StatefulWidget {
  final String title;
  final Function(UserModel?) onSelectUser;
  final String? initialPayroll;

  const PayRollInput({
    super.key,
    required this.title,
    required this.onSelectUser,
    this.initialPayroll,
  });

  @override
  State<StatefulWidget> createState() =>
      _PayRollInputState();
}

class _PayRollInputState extends State<PayRollInput> {
  UserModel? _user;
  final TextEditingController _codeController =
      TextEditingController();
  @override
  void initState() {
    super.initState();
    _codeController.text = widget.initialPayroll ?? '';
    if (_codeController.text.isNotEmpty) {
      getUser(_codeController.text);
    }
  }

  final AuthService _userService = AuthService();

  // 2026-12-16: trước đây MỖI phím gõ gửi một lượt tra cứu ("9", "93", "938", "9380") và lượt nào về SAU CÙNG thắng — trên mạng di động
  // các lượt về lộn thứ tự (gõ đủ "9380" nhưng lượt "93" -> 404 về muộn hơn) làm `user` bị đặt lại null -> báo "Vui lòng nhập thẻ lương."
  // dù ô đã có số thẻ đúng. Nay: đợi ngừng gõ 350 ms mới tra, và bỏ kết quả của mọi lượt không còn là lượt mới nhất.
  // (Prod ghi nhận ~560 lượt 404 + ~100 lượt 400 trong 5 giờ chỉ do gõ dở/xoá ô này.)
  Timer? _debounce;
  int _seq = 0;

  @override
  void dispose() {
    _debounce?.cancel();
    _codeController.dispose();
    super.dispose();
  }

  void getUser(String code) {
    code = code.trim();
    _debounce?.cancel();
    final seq = ++_seq;

    if (code.isEmpty) {
      // Ô trống: không cần hỏi máy chủ
      if (_user != null) setState(() => _user = null);
      widget.onSelectUser(null);
      return;
    }
    _debounce = Timer(
      const Duration(milliseconds: 350),
      () => _lookup(code, seq),
    );
  }

  Future<void> _lookup(String code, int seq) async {
    var result = await _userService.getUser(code);

    // Có lượt tra mới hơn (đã gõ thêm/xoá) hoặc màn hình đã đóng: bỏ kết quả cũ
    if (!mounted || seq != _seq) return;
    if (result['status'] == 'error') {
      setState(() {
        _user = null;
      });
      widget.onSelectUser(null);
    } else {
      var data = result['data'];

      setState(() {
        _user = UserModel.fromJson(data);
        widget.onSelectUser(UserModel.fromJson(data));
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text.rich(
          TextSpan(
            text: widget.title,
            style: TextStyle(fontWeight: FontWeight.bold),
            children: [
              TextSpan(text: '  '),
              TextSpan(
                text:
                    '${_user?.fullName ?? ''} - ${_user?.salaryCode ?? ''}',
                style: TextStyle(
                  fontWeight: FontWeight.bold,
                  color: Colors.black,
                ),
              ),
            ],
          ),
        ),
        TextField(
          controller: _codeController,
          onChanged: (value) {
            getUser(value);
          },
        ),
      ],
    );
  }
}
